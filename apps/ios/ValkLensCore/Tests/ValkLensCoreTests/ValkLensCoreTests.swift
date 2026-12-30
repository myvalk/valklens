import XCTest
import CoreGraphics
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
            let realResult = try XCTUnwrap(recognizer.recognize(cgImage: realCG, preCropped: false))
            print("[CoreML Real Scan] FEN=\(realResult.fen) conf=\(Int(round(realResult.confidence * 100)))% time=\(realResult.elapsedMs)ms")
            if let expected = ProcessInfo.processInfo.environment["VALKLENS_EXPECTED_PLACEMENT"] {
                XCTAssertEqual(realResult.placement, expected)
            }
        }
    }
}
