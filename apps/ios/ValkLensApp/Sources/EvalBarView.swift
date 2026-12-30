import SwiftUI
import ValkLensCore

public struct EvalBarView: View {
    public let topLine: EngineLine?
    public let orientation: SideColor
    public let active: Bool
    public let palette: ValkPalette

    public var body: some View {
        let whiteFraction = active ? (topLine?.whiteBarPercent ?? 0.5) : 0.5
        let label = (active && topLine != nil) ? topLine!.formattedScore : "inactive"

        GeometryReader { geo in
            let fillHeight = geo.size.height * whiteFraction
            ZStack(alignment: orientation == .white ? .bottom : .top) {
                palette.evalBlack
                palette.evalWhite
                    .frame(height: fillHeight)
                    .animation(.easeOut(duration: 0.25), value: whiteFraction)

                Rectangle()
                    .fill(palette.tertiary.opacity(0.7))
                    .frame(height: 1)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .center)
            }
            .clipShape(Capsule())
            .overlay(
                Capsule()
                    .stroke(palette.outlineVariant, lineWidth: 0.75)
            )
        }
        .frame(width: 6)
        .accessibilityLabel("Stockfish evaluation \(label)")
    }
}
