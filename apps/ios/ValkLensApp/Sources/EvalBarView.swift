import SwiftUI
import ValkLensCore

public struct EvalBarView: View {
    public let topLine: EngineLine?
    public let orientation: SideColor
    public let active: Bool
    public let palette: ValkPalette

    public var body: some View {
        let whiteFraction = active ? (topLine?.whiteBarPercent ?? 0.5) : 0.5
        let label = (active && topLine != nil) ? topLine!.formattedScore : "—"
        let whiteWinning = (topLine?.scoreValue ?? 0) >= 0
        let labelAtBottom = (orientation == .white && whiteWinning) || (orientation == .black && !whiteWinning)

        GeometryReader { geo in
            let fillHeight = geo.size.height * whiteFraction
            ZStack(alignment: orientation == .white ? .bottom : .top) {
                palette.evalBlack
                palette.evalWhite
                    .frame(height: fillHeight)
                    .animation(.easeOut(duration: 0.25), value: whiteFraction)

                VStack {
                    if labelAtBottom { Spacer() }
                    Text(label)
                        .font(ValkFont.mono(8.5))
                        .foregroundStyle(whiteWinning ? Color(hex: 0x1C1B19) : Color(hex: 0xEAE8E3))
                        .lineLimit(1)
                        .minimumScaleFactor(0.75)
                        .padding(.vertical, 3)
                    if !labelAtBottom { Spacer() }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
            .clipShape(RoundedRectangle(cornerRadius: 4))
            .overlay(
                RoundedRectangle(cornerRadius: 4)
                    .stroke(palette.outlineVariant, lineWidth: 1)
            )
        }
        .frame(width: 26)
    }
}
