import Foundation

enum ProjectStatus: String, Codable, CaseIterable, Identifiable {
    case open
    case inProgress = "in_progress"
    case completed
    case unknown

    var id: String { rawValue }

    init(from decoder: Decoder) throws {
        let value = try decoder.singleValueContainer().decode(String.self)
        self = ProjectStatus(rawValue: value) ?? .unknown
    }

    var label: String {
        switch self {
        case .open: return "募集中"
        case .inProgress: return "進行中"
        case .completed: return "完了"
        case .unknown: return "状態不明"
        }
    }
}

struct Project: Codable, Hashable, Identifiable {
    let id: String
    let title: String
    let summary: String
    let category: String
    let region: String
    let budgetYen: Double
    let deadline: String
    let requiredCommitmentLevel: Double
    let status: ProjectStatus
    let allowsAdvice: Bool
    let cover: String

    var budgetText: String {
        budgetYen.formatted(.currency(code: "JPY").locale(Locale(identifier: "ja_JP")))
    }

    var commitmentText: String {
        requiredCommitmentLevel.formatted(.number.precision(.fractionLength(0...1)))
    }

    var displayRegion: String {
        Prefecture.all.contains(region) ? region : "未設定"
    }

    func matches(_ search: String, status filter: ProjectStatus?) -> Bool {
        if let filter, filter != status { return false }
        let query = search.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !query.isEmpty else { return true }
        return [title, summary, category, displayRegion].contains {
            $0.localizedStandardContains(query)
        }
    }
}

struct ProjectListResponse: Decodable {
    let items: [Project]
}

struct ProjectDetailResponse: Decodable {
    let project: Project
}

enum Prefecture {
    static let all = [
        "北海道", "青森県", "岩手県", "宮城県", "秋田県", "山形県", "福島県",
        "茨城県", "栃木県", "群馬県", "埼玉県", "千葉県", "東京都", "神奈川県",
        "新潟県", "富山県", "石川県", "福井県", "山梨県", "長野県", "岐阜県", "静岡県", "愛知県",
        "三重県", "滋賀県", "京都府", "大阪府", "兵庫県", "奈良県", "和歌山県",
        "鳥取県", "島根県", "岡山県", "広島県", "山口県",
        "徳島県", "香川県", "愛媛県", "高知県",
        "福岡県", "佐賀県", "長崎県", "熊本県", "大分県", "宮崎県", "鹿児島県", "沖縄県"
    ]
}
