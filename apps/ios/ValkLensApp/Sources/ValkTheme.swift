import SwiftUI

public enum ThemePreference: String, CaseIterable, Identifiable {
    case system
    case light
    case dark

    public var id: String { rawValue }

    public var label: String {
        switch self {
        case .system: return "Match system"
        case .light: return "Atelier light"
        case .dark: return "Atelier dark"
        }
    }

    public var colorScheme: ColorScheme? {
        switch self {
        case .system: return nil
        case .light: return .light
        case .dark: return .dark
        }
    }
}

public struct ValkPalette {
    public let bg: Color
    public let surfaceLowest: Color
    public let surfaceLow: Color
    public let surfaceContainer: Color
    public let surfaceHigh: Color

    public let primary: Color
    public let onPrimary: Color
    public let secondary: Color
    public let secondaryContainer: Color
    public let onSecondaryContainer: Color
    public let tertiary: Color
    public let onTertiary: Color
    public let tertiaryContainer: Color
    public let onTertiaryContainer: Color

    public let onSurface: Color
    public let onSurfaceVariant: Color
    public let outline: Color
    public let outlineVariant: Color

    public let success: Color
    public let error: Color
    public let errorContainer: Color
    public let onErrorContainer: Color

    public let boardLight: Color
    public let boardDark: Color
    public let evalWhite: Color
    public let evalBlack: Color

    public static let light = ValkPalette(
        bg: Color(hex: 0xF7F6F3),
        surfaceLowest: Color(hex: 0xFFFFFF),
        surfaceLow: Color(hex: 0xF2F1EE),
        surfaceContainer: Color(hex: 0xECEAE5),
        surfaceHigh: Color(hex: 0xE6E4DF),
        primary: Color(hex: 0x1C1B19),
        onPrimary: Color(hex: 0xFFFFFF),
        secondary: Color(hex: 0x5E5C58),
        secondaryContainer: Color(hex: 0xEAE8E3),
        onSecondaryContainer: Color(hex: 0x1C1B19),
        tertiary: Color(hex: 0x855425),
        onTertiary: Color(hex: 0xFFFFFF),
        tertiaryContainer: Color(hex: 0xF5ECE0),
        onTertiaryContainer: Color(hex: 0x4D2E0E),
        onSurface: Color(hex: 0x1C1B19),
        onSurfaceVariant: Color(hex: 0x5E5C58),
        outline: Color(hex: 0x78756F),
        outlineVariant: Color(hex: 0xD4D1CA),
        success: Color(hex: 0x2F6B48),
        error: Color(hex: 0xBA1A1A),
        errorContainer: Color(hex: 0xFFDAD6),
        onErrorContainer: Color(hex: 0x93000A),
        boardLight: Color(hex: 0xEFE6D5),
        boardDark: Color(hex: 0xA97D56),
        evalWhite: Color(hex: 0xF7F6F3),
        evalBlack: Color(hex: 0x262522)
    )

    public static let dark = ValkPalette(
        bg: Color(hex: 0x141311),
        surfaceLowest: Color(hex: 0x1C1B19),
        surfaceLow: Color(hex: 0x21201D),
        surfaceContainer: Color(hex: 0x272522),
        surfaceHigh: Color(hex: 0x312F2B),
        primary: Color(hex: 0xEBE8E1),
        onPrimary: Color(hex: 0x1C1B19),
        secondary: Color(hex: 0xB8B5AE),
        secondaryContainer: Color(hex: 0x33312E),
        onSecondaryContainer: Color(hex: 0xE2DFD8),
        tertiary: Color(hex: 0xE5B98A),
        onTertiary: Color(hex: 0x452809),
        tertiaryContainer: Color(hex: 0x4A2E13),
        onTertiaryContainer: Color(hex: 0xFBEAD6),
        onSurface: Color(hex: 0xEAE8E3),
        onSurfaceVariant: Color(hex: 0xB8B5AE),
        outline: Color(hex: 0x8B8881),
        outlineVariant: Color(hex: 0x45433E),
        success: Color(hex: 0x5FB882),
        error: Color(hex: 0xFFB4AB),
        errorContainer: Color(hex: 0x631217),
        onErrorContainer: Color(hex: 0xFFDAD6),
        boardLight: Color(hex: 0xDFD4C1),
        boardDark: Color(hex: 0x946C49),
        evalWhite: Color(hex: 0xEAE8E3),
        evalBlack: Color(hex: 0x141311)
    )

    public static func forScheme(_ scheme: ColorScheme) -> ValkPalette {
        scheme == .dark ? .dark : .light
    }
}

public enum ValkFont {
    public static func display(_ size: CGFloat) -> Font {
        .custom("Fraunces-SemiBold", size: size)
    }

    public static func sans(_ size: CGFloat, weight: Font.Weight = .regular) -> Font {
        switch weight {
        case .semibold, .bold, .heavy:
            return .custom("PlusJakartaSans-SemiBold", size: size)
        case .medium:
            return .custom("PlusJakartaSans-Medium", size: size)
        default:
            return .custom("PlusJakartaSans-Regular", size: size)
        }
    }

    public static func mono(_ size: CGFloat) -> Font {
        .custom("JetBrainsMono-Medium", size: size).monospacedDigit()
    }
}

public extension Color {
    init(hex: UInt32, opacity: Double = 1.0) {
        let r = Double((hex >> 16) & 0xFF) / 255.0
        let g = Double((hex >> 8) & 0xFF) / 255.0
        let b = Double(hex & 0xFF) / 255.0
        self.init(.sRGB, red: r, green: g, blue: b, opacity: opacity)
    }
}
