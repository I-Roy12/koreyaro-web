import Foundation

struct MockProjectAPI: ProjectAPI {
    func list(region: String?) async throws -> [Project] {
        try Task.checkCancellation()
        return Self.projects.filter { region == nil || $0.region == region }
    }

    func detail(id: String) async throws -> Project {
        try Task.checkCancellation()
        guard let project = Self.projects.first(where: { $0.id == id }) else {
            throw ProjectAPIError.http(404)
        }
        return project
    }

    // Fictional data for this read-only prototype. Never sent to the server.
    static let projects: [Project] = [
        .init(id: "sample-01", title: "地域のクリエイターと小さな展示会を開く",
              summary: "イラスト・写真・音楽の作品を集め、みんなで展示と交流の場をつくります。会場探し、広報、当日運営を手伝っていただける方を募集しています。",
              category: "アート", region: "神奈川県", budgetYen: 30000,
              deadline: "2027-02-28", requiredCommitmentLevel: 6,
              status: .open, allowsAdvice: true, cover: "linear-gradient(135deg, #f46036, #f0a202)"),
        .init(id: "sample-02", title: "地域マルシェの企画と運営",
              summary: "出店者募集から運営計画まで。地域のお店やクリエイターと協力して一日限りのイベントをつくります。",
              category: "イベント", region: "東京都", budgetYen: 120000,
              deadline: "2027-03-21", requiredCommitmentLevel: 8,
              status: .open, allowsAdvice: true, cover: "linear-gradient(135deg, #1b998b, #2d3047)"),
        .init(id: "sample-03", title: "仲間と小さなWebサービスをつくる",
              summary: "便利な予約管理ツールを制作するプロジェクト。オンラインでのUI設計や開発を進めています。",
              category: "開発", region: "福岡県", budgetYen: 90000,
              deadline: "2027-03-26", requiredCommitmentLevel: 7,
              status: .inProgress, allowsAdvice: false, cover: "linear-gradient(135deg, #2d3047, #419d78)"),
        .init(id: "sample-04", title: "街の魅力を伝えるショートムービー",
              summary: "撮影や編集が好きな人が集まり、身近な街の魅力を映像で伝える作品を作ります。",
              category: "映像", region: "大阪府", budgetYen: 60000,
              deadline: "2027-04-02", requiredCommitmentLevel: 5,
              status: .open, allowsAdvice: false, cover: "linear-gradient(135deg, #ff7f50, #1b998b)"),
        .init(id: "sample-05", title: "公園の清掃ボランティア",
              summary: "参加者と一緒に地域の公園をきれいにします。小さく始めて、定期的に続けることが目標です。",
              category: "地域活動", region: "神奈川県", budgetYen: 0,
              deadline: "未設定", requiredCommitmentLevel: 3,
              status: .completed, allowsAdvice: false, cover: "linear-gradient(135deg, #419d78, #1b998b)")
    ]
}
