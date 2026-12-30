import SwiftUI
import UIKit

public struct ImageCropSheet: View {
    public let image: UIImage
    public let subtitle: String
    public let palette: ValkPalette
    public let onScanFull: () -> Void
    public let onScanCropped: (UIImage) -> Void
    public let onCancel: () -> Void

    // Normalized crop box [0..1]
    @State private var cropRect = CGRect(x: 0.1, y: 0.15, width: 0.8, height: 0.7)
    @State private var dragStartRect: CGRect?

    public var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                Text(subtitle)
                    .font(ValkFont.sans(12.5))
                    .foregroundStyle(palette.onSurfaceVariant)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 10)
                    .background(palette.surfaceLow)

                GeometryReader { geo in
                    let fitted = fittedImageRect(imageSize: image.size, in: geo.size)
                    ZStack(alignment: .topLeading) {
                        Color(hex: 0x141311)

                        Image(uiImage: image)
                            .resizable()
                            .aspectRatio(contentMode: .fit)
                            .frame(width: fitted.width, height: fitted.height)
                            .position(x: fitted.midX, y: fitted.midY)

                        // Dimmed cutout + bronze viewfinder box
                        let box = CGRect(
                            x: fitted.minX + cropRect.minX * fitted.width,
                            y: fitted.minY + cropRect.minY * fitted.height,
                            width: cropRect.width * fitted.width,
                            height: cropRect.height * fitted.height
                        )

                        Rectangle()
                            .fill(Color.black.opacity(0.48))
                            .mask(
                                Rectangle()
                                    .overlay(
                                        Rectangle()
                                            .frame(width: box.width, height: box.height)
                                            .position(x: box.midX, y: box.midY)
                                            .blendMode(.destinationOut)
                                    )
                                    .compositingGroup()
                            )
                            .allowsHitTesting(false)

                        Rectangle()
                            .stroke(Color(hex: 0xE5B98A), lineWidth: 2)
                            .frame(width: box.width, height: box.height)
                            .position(x: box.midX, y: box.midY)
                            .allowsHitTesting(false)

                        // Drag inside box to reposition
                        Color.clear
                            .contentShape(Rectangle())
                            .frame(width: max(20, box.width - 28), height: max(20, box.height - 28))
                            .position(x: box.midX, y: box.midY)
                            .gesture(
                                DragGesture()
                                    .onChanged { val in
                                        let base = dragStartRect ?? cropRect
                                        if dragStartRect == nil { dragStartRect = base }
                                        let dx = val.translation.width / fitted.width
                                        let dy = val.translation.height / fitted.height
                                        let nx = min(1 - base.width, max(0, base.minX + dx))
                                        let ny = min(1 - base.height, max(0, base.minY + dy))
                                        cropRect = CGRect(x: nx, y: ny, width: base.width, height: base.height)
                                    }
                                    .onEnded { _ in dragStartRect = nil }
                            )

                        // 4 Draggable Corner Handles
                        cornerHandle(at: CGPoint(x: box.minX, y: box.minY), fitted: fitted, corner: .topLeft)
                        cornerHandle(at: CGPoint(x: box.maxX, y: box.minY), fitted: fitted, corner: .topRight)
                        cornerHandle(at: CGPoint(x: box.minX, y: box.maxY), fitted: fitted, corner: .bottomLeft)
                        cornerHandle(at: CGPoint(x: box.maxX, y: box.maxY), fitted: fitted, corner: .bottomRight)
                    }
                }

                HStack(spacing: 10) {
                    Button(action: onScanFull) {
                        Text("Scan full image")
                            .font(ValkFont.sans(13, weight: .semibold))
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 11)
                            .background(palette.surfaceLow)
                            .foregroundStyle(palette.onSurface)
                            .clipShape(RoundedRectangle(cornerRadius: 6))
                            .overlay(
                                RoundedRectangle(cornerRadius: 6)
                                    .stroke(palette.outlineVariant, lineWidth: 1)
                            )
                    }

                    Button {
                        if let cropped = cropImage(image, normalizedRect: cropRect) {
                            onScanCropped(cropped)
                        }
                    } label: {
                        Label("Scan selection", systemImage: "crop")
                            .font(ValkFont.sans(13, weight: .semibold))
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 11)
                            .background(palette.primary)
                            .foregroundStyle(palette.onPrimary)
                            .clipShape(RoundedRectangle(cornerRadius: 6))
                    }
                }
                .padding(14)
                .background(palette.surfaceLowest)
            }
            .navigationTitle("Crop chessboard")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel", action: onCancel)
                }
            }
        }
    }

    private enum Corner { case topLeft, topRight, bottomLeft, bottomRight }

    private func cornerHandle(at pt: CGPoint, fitted: CGRect, corner: Corner) -> some View {
        Circle()
            .fill(Color(hex: 0xE5B98A))
            .overlay(Circle().stroke(Color(hex: 0x1C1B19), lineWidth: 2))
            .frame(width: 24, height: 24)
            .position(pt)
            .gesture(
                DragGesture()
                    .onChanged { val in
                        let base = dragStartRect ?? cropRect
                        if dragStartRect == nil { dragStartRect = base }
                        let dx = val.translation.width / fitted.width
                        let dy = val.translation.height / fitted.height
                        let minSize: CGFloat = 0.12

                        var x0 = base.minX
                        var y0 = base.minY
                        var x1 = base.maxX
                        var y1 = base.maxY

                        switch corner {
                        case .topLeft:
                            x0 = min(x1 - minSize, max(0, base.minX + dx))
                            y0 = min(y1 - minSize, max(0, base.minY + dy))
                        case .topRight:
                            x1 = max(x0 + minSize, min(1, base.maxX + dx))
                            y0 = min(y1 - minSize, max(0, base.minY + dy))
                        case .bottomLeft:
                            x0 = min(x1 - minSize, max(0, base.minX + dx))
                            y1 = max(y0 + minSize, min(1, base.maxY + dy))
                        case .bottomRight:
                            x1 = max(x0 + minSize, min(1, base.maxX + dx))
                            y1 = max(y0 + minSize, min(1, base.maxY + dy))
                        }
                        cropRect = CGRect(x: x0, y: y0, width: x1 - x0, height: y1 - y0)
                    }
                    .onEnded { _ in dragStartRect = nil }
            )
    }

    private func fittedImageRect(imageSize: CGSize, in container: CGSize) -> CGRect {
        guard imageSize.width > 0, imageSize.height > 0, container.width > 0, container.height > 0 else {
            return .zero
        }
        let scale = min((container.width - 24) / imageSize.width, (container.height - 24) / imageSize.height)
        let w = imageSize.width * scale
        let h = imageSize.height * scale
        return CGRect(x: (container.width - w) / 2, y: (container.height - h) / 2, width: w, height: h)
    }

    private func cropImage(_ src: UIImage, normalizedRect: CGRect) -> UIImage? {
        // Normalize UIImage orientation first so CGImage pixel coordinates match display orientation
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        let upright = UIGraphicsImageRenderer(size: src.size, format: format).image { _ in
            src.draw(in: CGRect(origin: .zero, size: src.size))
        }
        guard let cg = upright.cgImage else { return nil }
        let pxRect = CGRect(
            x: normalizedRect.minX * CGFloat(cg.width),
            y: normalizedRect.minY * CGFloat(cg.height),
            width: normalizedRect.width * CGFloat(cg.width),
            height: normalizedRect.height * CGFloat(cg.height)
        ).integral
        guard let cropped = cg.cropping(to: pxRect) else { return nil }
        return UIImage(cgImage: cropped)
    }
}
