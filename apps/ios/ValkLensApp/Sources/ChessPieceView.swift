import SwiftUI
import ValkLensCore

/// Original minimal Staunton-inspired geometric chess piece renderer for ValkLens.
public struct ChessPieceView: View {
    public let piece: BoardPiece

    public init(piece: BoardPiece) {
        self.piece = piece
    }

    public var body: some View {
        Canvas { context, size in
            let s = min(size.width, size.height) / 45.0
            let ox = (size.width - 45.0 * s) / 2.0
            let oy = (size.height - 45.0 * s) / 2.0
            var transform = CGAffineTransform(translationX: ox, y: oy)
            transform = transform.scaledBy(x: s, y: s)

            let isWhite = piece.color == .white
            let fill = Color(hex: isWhite ? 0xFCFBF8 : 0x1E1D1B)
            let stroke = Color(hex: isWhite ? 0x1C1B19 : 0x141311)
            let detail = Color(hex: isWhite ? 0x1C1B19 : 0xE8E5DE)
            let strokeStyle = StrokeStyle(lineWidth: 1.65 * s, lineCap: .round, lineJoin: .round)
            let detailStyle = StrokeStyle(lineWidth: 1.2 * s, lineCap: .round, lineJoin: .round)

            func draw(_ path: Path) {
                let p = path.applying(transform)
                context.fill(p, with: .color(fill))
                context.stroke(p, with: .color(stroke), style: strokeStyle)
            }

            func drawDetail(_ path: Path) {
                let p = path.applying(transform)
                context.stroke(p, with: .color(detail), style: detailStyle)
            }

            switch piece.role {
            case .pawn:
                draw(Path(ellipseIn: CGRect(x: 17.5, y: 9.0, width: 10, height: 10)))
                var body = Path()
                body.move(to: CGPoint(x: 17, y: 22.5))
                body.addQuadCurve(to: CGPoint(x: 22.5, y: 18.5), control: CGPoint(x: 17, y: 19))
                body.addQuadCurve(to: CGPoint(x: 28, y: 22.5), control: CGPoint(x: 28, y: 19))
                body.addQuadCurve(to: CGPoint(x: 26.5, y: 25.8), control: CGPoint(x: 28, y: 24.5))
                body.addQuadCurve(to: CGPoint(x: 31.7, y: 35.5), control: CGPoint(x: 30.8, y: 29.2))
                body.addLine(to: CGPoint(x: 13.3, y: 35.5))
                body.addQuadCurve(to: CGPoint(x: 18.5, y: 25.8), control: CGPoint(x: 14.2, y: 29.2))
                body.addQuadCurve(to: CGPoint(x: 17, y: 22.5), control: CGPoint(x: 17, y: 24.5))
                body.closeSubpath()
                draw(body)
                draw(Path(roundedRect: CGRect(x: 11.5, y: 35.5, width: 22, height: 3.5), cornerRadius: 1.4))
                if !isWhite {
                    var line = Path()
                    line.move(to: CGPoint(x: 16, y: 35.5))
                    line.addLine(to: CGPoint(x: 29, y: 35.5))
                    drawDetail(line)
                }

            case .rook:
                var top = Path()
                top.move(to: CGPoint(x: 11, y: 10))
                top.addLine(to: CGPoint(x: 15.5, y: 10))
                top.addLine(to: CGPoint(x: 15.5, y: 13.5))
                top.addLine(to: CGPoint(x: 19.7, y: 13.5))
                top.addLine(to: CGPoint(x: 19.7, y: 10))
                top.addLine(to: CGPoint(x: 25.3, y: 10))
                top.addLine(to: CGPoint(x: 25.3, y: 13.5))
                top.addLine(to: CGPoint(x: 29.5, y: 13.5))
                top.addLine(to: CGPoint(x: 29.5, y: 10))
                top.addLine(to: CGPoint(x: 34, y: 10))
                top.addLine(to: CGPoint(x: 34, y: 17.5))
                top.addLine(to: CGPoint(x: 30.8, y: 20.3))
                top.addLine(to: CGPoint(x: 14.2, y: 20.3))
                top.addLine(to: CGPoint(x: 11, y: 17.5))
                top.closeSubpath()
                draw(top)

                var shaft = Path()
                shaft.move(to: CGPoint(x: 14.5, y: 20.3))
                shaft.addLine(to: CGPoint(x: 30.5, y: 20.3))
                shaft.addLine(to: CGPoint(x: 31.8, y: 32.5))
                shaft.addLine(to: CGPoint(x: 13.2, y: 32.5))
                shaft.closeSubpath()
                draw(shaft)
                draw(Path(roundedRect: CGRect(x: 10.5, y: 32.5, width: 24, height: 3), cornerRadius: 1.0))
                draw(Path(roundedRect: CGRect(x: 9, y: 35.5, width: 27, height: 3.5), cornerRadius: 1.4))
                var d = Path()
                d.move(to: CGPoint(x: 14.5, y: 20.3)); d.addLine(to: CGPoint(x: 30.5, y: 20.3))
                d.move(to: CGPoint(x: 13.2, y: 32.5)); d.addLine(to: CGPoint(x: 31.8, y: 32.5))
                drawDetail(d)

            case .knight:
                var k = Path()
                k.move(to: CGPoint(x: 13.5, y: 35.5))
                k.addQuadCurve(to: CGPoint(x: 20.5, y: 20), control: CGPoint(x: 15, y: 26))
                k.addLine(to: CGPoint(x: 15, y: 22.3))
                k.addLine(to: CGPoint(x: 11.5, y: 20.5))
                k.addLine(to: CGPoint(x: 11, y: 16.7))
                k.addLine(to: CGPoint(x: 16.2, y: 11.9))
                k.addLine(to: CGPoint(x: 17.7, y: 7.5))
                k.addLine(to: CGPoint(x: 21.1, y: 10.1))
                k.addQuadCurve(to: CGPoint(x: 32.5, y: 17.8), control: CGPoint(x: 29, y: 10.2))
                k.addQuadCurve(to: CGPoint(x: 32.7, y: 35.5), control: CGPoint(x: 34, y: 25))
                k.closeSubpath()
                draw(k)
                draw(Path(roundedRect: CGRect(x: 10, y: 35.5, width: 25, height: 3.5), cornerRadius: 1.4))
                context.fill(
                    Path(ellipseIn: CGRect(x: 16.0, y: 14.0, width: 2.3, height: 2.3)).applying(transform),
                    with: .color(detail)
                )
                var mane = Path()
                mane.move(to: CGPoint(x: 26, y: 14.5))
                mane.addQuadCurve(to: CGPoint(x: 29.3, y: 27.5), control: CGPoint(x: 29.5, y: 19))
                drawDetail(mane)

            case .bishop:
                draw(Path(ellipseIn: CGRect(x: 19.9, y: 5.9, width: 5.2, height: 5.2)))
                var mitre = Path()
                mitre.move(to: CGPoint(x: 14.8, y: 29))
                mitre.addQuadCurve(to: CGPoint(x: 22.5, y: 11.5), control: CGPoint(x: 12.2, y: 19))
                mitre.addQuadCurve(to: CGPoint(x: 30.2, y: 29), control: CGPoint(x: 32.8, y: 19))
                mitre.closeSubpath()
                draw(mitre)
                var cross = Path()
                cross.move(to: CGPoint(x: 19, y: 20.5)); cross.addLine(to: CGPoint(x: 26, y: 20.5))
                cross.move(to: CGPoint(x: 22.5, y: 17)); cross.addLine(to: CGPoint(x: 22.5, y: 24))
                drawDetail(cross)
                draw(Path(roundedRect: CGRect(x: 13.5, y: 29, width: 18, height: 3.2), cornerRadius: 1.2))
                draw(Path(roundedRect: CGRect(x: 10, y: 34.5, width: 25, height: 4.0), cornerRadius: 1.5))

            case .queen:
                let tips: [CGPoint] = [
                    CGPoint(x: 7.5, y: 13.5), CGPoint(x: 14.5, y: 9.5),
                    CGPoint(x: 22.5, y: 8), CGPoint(x: 30.5, y: 9.5), CGPoint(x: 37.5, y: 13.5)
                ]
                for pt in tips {
                    draw(Path(ellipseIn: CGRect(x: pt.x - 2.1, y: pt.y - 2.1, width: 4.2, height: 4.2)))
                }
                var crown = Path()
                crown.move(to: CGPoint(x: 11.5, y: 31.5))
                crown.addLine(to: CGPoint(x: 8.2, y: 15.8))
                crown.addLine(to: CGPoint(x: 15.5, y: 23))
                crown.addLine(to: CGPoint(x: 16.5, y: 11.8))
                crown.addLine(to: CGPoint(x: 22.5, y: 21.6))
                crown.addLine(to: CGPoint(x: 28.5, y: 11.8))
                crown.addLine(to: CGPoint(x: 29.5, y: 23))
                crown.addLine(to: CGPoint(x: 36.8, y: 15.8))
                crown.addLine(to: CGPoint(x: 33.5, y: 31.5))
                crown.closeSubpath()
                draw(crown)
                draw(Path(roundedRect: CGRect(x: 11.5, y: 31.5, width: 22, height: 4.0), cornerRadius: 1.2))
                draw(Path(roundedRect: CGRect(x: 10, y: 35.5, width: 25, height: 3.5), cornerRadius: 1.4))
                var band = Path()
                band.move(to: CGPoint(x: 13, y: 31.5)); band.addLine(to: CGPoint(x: 32, y: 31.5))
                drawDetail(band)

            case .king:
                var cross = Path()
                cross.move(to: CGPoint(x: 22.5, y: 6.5)); cross.addLine(to: CGPoint(x: 22.5, y: 13.5))
                cross.move(to: CGPoint(x: 19.3, y: 9.2)); cross.addLine(to: CGPoint(x: 25.7, y: 9.2))
                context.stroke(cross.applying(transform), with: .color(stroke), style: StrokeStyle(lineWidth: 2.1 * s, lineCap: .round))

                draw(Path(ellipseIn: CGRect(x: 16.3, y: 14, width: 12.4, height: 10)))
                var body = Path()
                body.move(to: CGPoint(x: 11.5, y: 31.5))
                body.addQuadCurve(to: CGPoint(x: 11.5, y: 19), control: CGPoint(x: 8.2, y: 25))
                body.addQuadCurve(to: CGPoint(x: 22.5, y: 23.2), control: CGPoint(x: 17, y: 16.8))
                body.addQuadCurve(to: CGPoint(x: 33.5, y: 19), control: CGPoint(x: 28, y: 16.8))
                body.addQuadCurve(to: CGPoint(x: 33.5, y: 31.5), control: CGPoint(x: 36.8, y: 25))
                body.closeSubpath()
                draw(body)
                draw(Path(roundedRect: CGRect(x: 12, y: 31.5, width: 21, height: 4.0), cornerRadius: 1.2))
                draw(Path(roundedRect: CGRect(x: 10, y: 35.5, width: 25, height: 3.5), cornerRadius: 1.4))
                var d = Path()
                d.move(to: CGPoint(x: 13.2, y: 31.5)); d.addLine(to: CGPoint(x: 31.8, y: 31.5))
                d.move(to: CGPoint(x: 22.5, y: 22.8)); d.addLine(to: CGPoint(x: 22.5, y: 31.2))
                drawDetail(d)
            }
        }
        .aspectRatio(1, contentMode: .fit)
    }
}
