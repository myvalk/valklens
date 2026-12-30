import SwiftUI
import ValkLensCore

/// Renders the exact Lichess `cburnett` vector SVG chess pieces matching the Chrome extension widget.
public struct ChessPieceView: View {
    public let piece: BoardPiece

    public init(piece: BoardPiece) {
        self.piece = piece
    }

    private var assetName: String {
        let colorPrefix = piece.color == .white ? "w" : "b"
        let roleSuffix = String(piece.role.uppercaseSymbol)
        return "piece-\(colorPrefix)\(roleSuffix)"
    }

    public var body: some View {
        Image(assetName)
            .resizable()
            .interpolation(.high)
            .aspectRatio(1, contentMode: .fit)
    }
}
