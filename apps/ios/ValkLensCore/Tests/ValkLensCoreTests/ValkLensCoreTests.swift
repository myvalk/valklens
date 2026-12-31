import XCTest
import CoreGraphics
import CoreML
import ImageIO
@testable import ValkLensCore

final class ValkLensCoreTests: XCTestCase {
    func testFENNormalizationAndTurnToggle() throws {
        let pos = try XCTUnwrap(ChessPosition.parse(fen: "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR", defaultTurn: .black))
        XCTAssertEqual(pos.fen, "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1")
        XCTAssertEqual(pos.withTurn(.white).fen, "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1")
    }

    func testRotate180RestoresStartPosition() throws {
        let inverted = try XCTUnwrap(ChessPosition.parse(fen: "RNBKQBNR/PPPPPPPP/8/8/8/8/pppppppp/rnbkqbnr w - - 0 1"))
        XCTAssertEqual(inverted.rotated180().fen, ChessPosition.startFEN)
    }

    func testLegalMoveAndPGNRoundTrip() throws {
        let baseFen = "rnb1k1nr/ppp1pp1p/6p1/3q4/5P2/2P2N2/P1PP2PP/R1BQKB1R w KQkq - 0 1"
        let tl = GameTimeline(initialFEN: baseFen)
        let f1 = try XCTUnwrap(Square(algebraic: "f1"))
        let e2 = try XCTUnwrap(Square(algebraic: "e2"))
        let after = try XCTUnwrap(tl.playing(from: f1, to: e2))
        XCTAssertEqual(after.moves.first?.san, "Be2")
        XCTAssertEqual(after.currentFEN, "rnb1k1nr/ppp1pp1p/6p1/3q4/5P2/2P2N2/P1PPB1PP/R1BQK2R b KQkq - 1 1")

        let pgn = after.toPGN()
        XCTAssertTrue(pgn.contains("[SetUp \"1\"]"))
        XCTAssertTrue(pgn.contains("1. Be2 *"))

        let reloaded = try XCTUnwrap(GameTimeline.fromPGN(pgn))
        XCTAssertEqual(reloaded.moves.count, 1)
        XCTAssertEqual(reloaded.moves[0].san, "Be2")
    }

    func testUCILineToSAN() {
        let san = GameTimeline.uciLineToSAN(
            fen: ChessPosition.startFEN,
            uciMoves: ["e2e4", "e7e5", "g1f3", "b8c6"]
        )
        XCTAssertEqual(san, ["e4", "e5", "Nf3", "Nc6"])
    }

    func testExportURLs() {
        let lichess = ExportLinks.lichessAnalysisURL(fen: ChessPosition.startFEN, orientation: .black)
        XCTAssertEqual(
            lichess?.absoluteString,
            "https://lichess.org/analysis/standard/rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR_w_KQkq_-_0_1?color=black"
        )
        let chessCom = ExportLinks.chessComAnalysisURL(fen: ChessPosition.startFEN, orientation: .black)
        XCTAssertTrue(chessCom?.absoluteString.contains("flip=true") == true)
    }

    func testCoreMLModelLoadsAndRecognizesBoard() throws {
        // Smoke-test Core ML model loading & inference on a synthetic chessboard image
        let recognizer = ChessTileRecognizer()
        // Verify model compiles & runs without throwing on a neutral 256x256 image
        let colorSpace = CGColorSpaceCreateDeviceRGB()
        var pixels = [UInt8](repeating: 200, count: 256 * 256 * 4)
        for y in 0..<256 {
            for x in 0..<256 {
                let dark = ((x / 32) + (y / 32)) % 2 == 1
                let v: UInt8 = dark ? 110 : 230
                let off = (y * 256 + x) * 4
                pixels[off] = v
                pixels[off + 1] = v
                pixels[off + 2] = v
                pixels[off + 3] = 255
            }
        }
        let provider = CGDataProvider(data: Data(pixels) as CFData)!
        let cg = CGImage(
            width: 256,
            height: 256,
            bitsPerComponent: 8,
            bitsPerPixel: 32,
            bytesPerRow: 256 * 4,
            space: colorSpace,
            bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue),
            provider: provider,
            decode: nil,
            shouldInterpolate: false,
            intent: .defaultIntent
        )!

        let result = try XCTUnwrap(recognizer.recognize(cgImage: cg, preCropped: true))
        XCTAssertEqual(result.placement, "8/8/8/8/8/8/8/8")
        XCTAssertGreaterThan(result.confidence, 0.8)

        // Optional real screenshot check when VALKLENS_TEST_IMAGE is provided
        if let imgPath = ProcessInfo.processInfo.environment["VALKLENS_TEST_IMAGE"],
           let src = CGImageSourceCreateWithURL(URL(fileURLWithPath: imgPath) as CFURL, nil),
           let realCG = CGImageSourceCreateImageAtIndex(src, 0, nil) {
            let all = try recognizer.recognizeAll(cgImage: realCG, preCropped: false)
            let realResult = try XCTUnwrap(all.first)
            print("[CoreML Real Scan] count=\(all.count) FEN=\(realResult.fen) conf=\(Int(round(realResult.confidence * 100)))% time=\(realResult.elapsedMs)ms")
            if let expectedCount = ProcessInfo.processInfo.environment["VALKLENS_EXPECTED_COUNT"].flatMap(Int.init) {
                XCTAssertEqual(all.count, expectedCount)
            }
            if let expected = ProcessInfo.processInfo.environment["VALKLENS_EXPECTED_PLACEMENT"] {
                XCTAssertEqual(realResult.placement, expected)
            }
        }
    }

    func testReadProbsRespectsPaddedRowStrides() throws {
        // Simulate Apple Neural Engine / GPU padded row stride (16 elements per 13-class row)
        let paddedStride = 16
        let buffer = UnsafeMutablePointer<Float>.allocate(capacity: 64 * paddedStride)
        buffer.initialize(repeating: 0, count: 64 * paddedStride)
        defer { buffer.deallocate() }

        // Put high probability on class 0 ('1' = empty) for all squares except:
        // tile 0 (a1) -> class 3 ('R'), tile 63 (h8) -> class 7 ('k')
        for tile in 0..<64 {
            let cls: Int
            if tile == 0 { cls = 3 }       // 'R' on a1
            else if tile == 63 { cls = 7 } // 'k' on h8
            else { cls = 0 }               // empty
            buffer[tile * paddedStride + cls] = 0.99
            // Fill padding slots with huge bogus values to ensure they are never read
            buffer[tile * paddedStride + 13] = 999.0
            buffer[tile * paddedStride + 14] = 999.0
            buffer[tile * paddedStride + 15] = 999.0
        }

        let stridedArray = try MLMultiArray(
            dataPointer: UnsafeMutableRawPointer(buffer),
            shape: [64, 13],
            dataType: .float32,
            strides: [NSNumber(value: paddedStride), 1]
        )

        let probs = try ChessTileRecognizer.readProbs(from: stridedArray)
        let pred = ChessboardDetector.probsToPlacement(probs)
        XCTAssertEqual(pred.placement, "7k/8/8/8/8/8/8/R7")
        XCTAssertGreaterThan(pred.minConfidence, 0.98)
    }

    func testCheckTurnAutoResolutionAndEngineValidation() throws {
        // Black king on g7 is in check from White rook on d7
        let illegalWhiteTurn = try XCTUnwrap(
            ChessPosition.parse(fen: "8/3R2k1/4p1p1/4P1b1/1P3r1P/7K/8/8 w - - 0 1")
        )
        XCTAssertNotNil(illegalWhiteTurn.engineValidationError)
        XCTAssertTrue(illegalWhiteTurn.engineValidationError?.contains("Black") == true)

        let autoResolved = illegalWhiteTurn.resolvingCheckTurn()
        XCTAssertEqual(autoResolved.turn, .black)
        XCTAssertNil(autoResolved.engineValidationError)

        // Pawn on rank 1 is illegal for Stockfish
        let badPawn = try XCTUnwrap(ChessPosition.parse(fen: "4k3/8/8/8/8/8/8/P3K3 w - - 0 1"))
        XCTAssertNotNil(badPawn.engineValidationError)
    }

    func testCheckHighlightPromotionDetectionAndUCISequence() throws {
        let start = try XCTUnwrap(ChessPosition.parse(fen: ChessPosition.startFEN))
        XCTAssertNil(start.checkedKingSquare)

        let blackChecked = try XCTUnwrap(ChessPosition.parse(fen: "6R1/8/p3K1kp/8/6p1/P7/7P/8 b - - 0 1"))
        XCTAssertEqual(blackChecked.checkedKingSquare, Square(algebraic: "g6"))

        let promo = try XCTUnwrap(ChessPosition.parse(fen: "3r4/4P3/8/8/8/8/8/4K2k w - - 0 1"))
        XCTAssertTrue(promo.isPromotionMove(from: Square(algebraic: "e7")!, to: Square(algebraic: "e8")!))
        XCTAssertTrue(promo.isPromotionMove(from: Square(algebraic: "e7")!, to: Square(algebraic: "d8")!))
        XCTAssertFalse(promo.isPromotionMove(from: Square(algebraic: "e1")!, to: Square(algebraic: "e2")!))

        let tl = GameTimeline(initialFEN: ChessPosition.startFEN)
        let jumped = try XCTUnwrap(tl.playingUCISequence(["e2e4", "e7e5", "g1f3"]))
        XCTAssertEqual(jumped.moves.map(\.san), ["e4", "e5", "Nf3"])
        XCTAssertEqual(jumped.currentIndex, 3)

        // Offline ECO lookup by FEN & timeline
        let najdorf = "rnbqkb1r/1p2pppp/p2p1n2/8/3NP3/2N5/PPP2PPP/R1BQKB1R w KQkq - 0 6"
        XCTAssertEqual(ECOOpenings.lookup(fen: najdorf), OpeningInfo(eco: "B90", name: "Sicilian: Najdorf"))
        let playedNajdorf = try XCTUnwrap(
            tl.playingUCISequence(["e2e4", "c7c5", "g1f3", "d7d6", "d2d4", "c5d4", "f3d4", "g8f6", "b1c3", "a7a6", "h2h3"])
        )
        XCTAssertEqual(ECOOpenings.lookup(timeline: playedNajdorf), OpeningInfo(eco: "B90", name: "Sicilian: Najdorf"))

        // Threat position flips side when not in check, nil when in check
        XCTAssertEqual(start.threatPosition?.turn, .black)
        XCTAssertNil(blackChecked.threatPosition)
    }

    func testLastMoveTurnDetectorOnHighlightedSquares() {
        let size = 256
        let sq = size / 8
        func makeBoard(highlights: [(Int, Int, UInt8, UInt8, UInt8)]) -> [UInt8] {
            var rgba = [UInt8](repeating: 255, count: size * size * 4)
            for y in 0..<size {
                let r = y / sq
                for x in 0..<size {
                    let c = x / sq
                    let off = (y * size + x) * 4
                    if let hl = highlights.first(where: { $0.0 == r && $0.1 == c }) {
                        rgba[off] = hl.2; rgba[off + 1] = hl.3; rgba[off + 2] = hl.4
                    } else if (r + c) % 2 == 0 {
                        rgba[off] = 240; rgba[off + 1] = 217; rgba[off + 2] = 181
                    } else {
                        rgba[off] = 181; rgba[off + 1] = 136; rgba[off + 2] = 99
                    }
                }
            }
            return rgba
        }

        let corners = BoardCorners(x0: 0, y0: 0, x1: size, y1: size)
        // Black Rook g1 -> h1 => White to move
        let blackMoved = makeBoard(highlights: [(7, 6, 170, 162, 58), (7, 7, 205, 210, 106)])
        XCTAssertEqual(
            LastMoveTurnDetector.inferTurn(
                rgba: blackMoved,
                width: size,
                height: size,
                corners: corners,
                placement: "8/8/5k2/6RK/5P1P/8/8/7r",
                orientation: .white
            ),
            .white
        )

        // White Rook e7 -> e8 => Black to move
        let whiteMoved = makeBoard(highlights: [(1, 4, 186, 202, 68), (0, 4, 246, 246, 105)])
        XCTAssertEqual(
            LastMoveTurnDetector.inferTurn(
                rgba: whiteMoved,
                width: size,
                height: size,
                corners: corners,
                placement: "4R3/8/5k2/7K/5P1P/8/8/6r1",
                orientation: .white
            ),
            .black
        )

        // Unhighlighted board => nil
        let plain = makeBoard(highlights: [])
        XCTAssertNil(
            LastMoveTurnDetector.inferTurn(
                rgba: plain,
                width: size,
                height: size,
                corners: corners,
                placement: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR",
                orientation: .white
            )
        )
    }

    func testLiveChessCloudParsersAndGameReplay() throws {
        XCTAssertEqual(
            LiveChessCloud.parseID("https://view.livechesscloud.com/#F5BF832B-B332-4044-873E-5A41B043128F"),
            "f5bf832b-b332-4044-873e-5a41b043128f"
        )
        XCTAssertNil(LiveChessCloud.parseID("not-a-broadcast"))

        let target = try XCTUnwrap(
            LiveChessCloud.parseTarget("https://1.pool.livechesscloud.com/get/f5bf832b-b332-4044-873e-5a41b043128f/round-4/game-3.json?poll")
        )
        XCTAssertEqual(target.id, "f5bf832b-b332-4044-873e-5a41b043128f")
        XCTAssertEqual(target.roundNumber, 4)
        XCTAssertEqual(target.boardNumber, 3)

        XCTAssertEqual(
            LiveChessCloud.parseMoveToken("d4 3300+3"),
            ParsedLiveMoveToken(san: "d4", remainingSec: 3300, spentSec: 3)
        )
        XCTAssertEqual(
            LiveChessCloud.parseMoveToken("Rb6 +148"),
            ParsedLiveMoveToken(san: "Rb6", remainingSec: nil, spentSec: 148)
        )
        XCTAssertEqual(
            LiveChessCloud.parseMoveToken("0-0-0 905+12"),
            ParsedLiveMoveToken(san: "O-O-O", remainingSec: 905, spentSec: 12)
        )
        XCTAssertEqual(LiveChessCloud.formatClockSeconds(944), "15:44")
        XCTAssertEqual(LiveChessCloud.formatClockSeconds(3661), "1:01:01")
        XCTAssertEqual(LiveChessCloud.normalizeResult("DRAW"), "½-½")
        XCTAssertEqual(LiveChessCloud.normalizeResult("WHITEWIN"), "1-0")
        XCTAssertNil(LiveChessCloud.normalizeResult("ONGOING"))

        XCTAssertEqual(
            LiveChessCloud.pickDefaultRound([
                BroadcastRoundSummary(roundNumber: 1, gameCount: 7, liveCount: 0),
                BroadcastRoundSummary(roundNumber: 2, gameCount: 7, liveCount: 2),
                BroadcastRoundSummary(roundNumber: 3, gameCount: 0, liveCount: 0),
            ]),
            2
        )

        let json = """
        {
          "live": true,
          "result": "ONGOING",
          "moves": ["d4 3300+3", "Nf6 3290+10", "c4 3280+15", "e6 +20"]
        }
        """.data(using: .utf8)!
        let snap = try LiveChessCloud.parseGameJSON(json, etag: "\"v1\"")
        XCTAssertTrue(snap.live)
        XCTAssertNil(snap.result)
        XCTAssertEqual(snap.moveCount, 4)
        XCTAssertEqual(snap.timeline.moves.map(\.san), ["d4", "Nf6", "c4", "e6"])
        XCTAssertEqual(snap.whiteClockSec, 3280)
        XCTAssertEqual(snap.blackClockSec, 3290)
        XCTAssertEqual(snap.clockRunning, .white)
        XCTAssertEqual(snap.etag, "\"v1\"")
    }

    func testCastlingTogglesAndEnPassantHelpers() throws {
        let start = try XCTUnwrap(ChessPosition.parse(fen: ChessPosition.startFEN))
        XCTAssertEqual(start.availableCastlingRights, "KQkq")

        let noWK = start.togglingCastlingRight("K")
        XCTAssertEqual(noWK.castling, "Qkq")
        XCTAssertEqual(noWK.togglingCastlingRight("K").castling, "KQkq")

        let noRooks = try XCTUnwrap(ChessPosition.parse(fen: "4k3/8/8/8/8/8/8/4K3 w - - 0 1"))
        XCTAssertEqual(noRooks.availableCastlingRights, "-")
        XCTAssertEqual(noRooks.togglingCastlingRight("K").castling, "-")

        let epPos = try XCTUnwrap(
            ChessPosition.parse(fen: "rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2")
        )
        XCTAssertEqual(epPos.validEnPassantSquares.map(\.algebraic), ["d6"])
        let withEp = epPos.withEnPassant(Square(algebraic: "d6"))
        XCTAssertEqual(withEp.enPassant?.algebraic, "d6")
        XCTAssertNil(withEp.withEnPassant(nil).enPassant)
    }
}
