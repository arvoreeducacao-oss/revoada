// swift-tools-version: 6.1
import PackageDescription

let package = Package(
    name: "Parrot",
    defaultLocalization: "pt-BR",
    platforms: [.macOS(.v14)],
    dependencies: [
        .package(url: "https://github.com/livekit/client-sdk-swift.git", from: "2.19.0"),
    ],
    targets: [
        .executableTarget(
            name: "Parrot",
            dependencies: [.product(name: "LiveKit", package: "client-sdk-swift")],
            path: "Sources/Parrot",
            swiftSettings: [.swiftLanguageMode(.v5)]
        ),
        .testTarget(
            name: "ParrotTests",
            dependencies: ["Parrot"],
            path: "Tests/ParrotTests",
            swiftSettings: [.swiftLanguageMode(.v5)]
        ),
    ]
)
