// swift-tools-version: 5.10
import PackageDescription

let package = Package(
    name: "ValkLensCore",
    platforms: [
        .iOS(.v17),
        .macOS(.v14)
    ],
    products: [
        .library(
            name: "ValkLensCore",
            targets: ["ValkLensCore"]
        )
    ],
    targets: [
        .target(
            name: "ValkLensCore",
            exclude: [
                "Resources/ChessTilesV2.mlpackage"
            ],
            resources: [
                .copy("Resources/ChessTilesV2.mlmodelc")
            ]
        ),
        .testTarget(
            name: "ValkLensCoreTests",
            dependencies: ["ValkLensCore"]
        )
    ]
)
