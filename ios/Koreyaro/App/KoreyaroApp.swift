import Foundation
import SwiftUI

@main
struct KoreyaroApp: App {
    private let mode = AppMode.resolve(
        rawValue: Bundle.main.object(forInfoDictionaryKey: "KoreyaroAPIBaseURL") as? String
    )

    var body: some Scene {
        WindowGroup {
            ProjectListView(api: mode.makeAPI(), mode: mode)
                .tint(KoreyaroTheme.mint)
        }
    }
}
