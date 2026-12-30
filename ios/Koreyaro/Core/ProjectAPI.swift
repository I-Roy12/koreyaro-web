import Foundation

protocol ProjectAPI {
    func list(region: String?) async throws -> [Project]
    func detail(id: String) async throws -> Project
}

enum ProjectAPIError: LocalizedError, Equatable {
    case invalidConfiguration
    case invalidRequest
    case invalidResponse
    case http(Int)
    case decoding
    case network

    var errorDescription: String? {
        switch self {
        case .invalidConfiguration:
            return "接続先の設定が正しくありません。HTTPSの検証用URLを設定してください。"
        case .invalidRequest:
            return "リクエストの内容が正しくありません。"
        case .invalidResponse:
            return "サーバーから正しい応答がありませんでした。"
        case .http(401):
            return "ログインが必要です。"
        case .http(403):
            return "この募集を閲覧する権限がありません。"
        case .http(404):
            return "募集が見つかりませんでした。"
        case .http(429):
            return "アクセスが集中しています。少し待ってから再試行してください。"
        case .http(let code) where (500...599).contains(code):
            return "サーバーで問題が発生しました。時間をおいて再試行してください。"
        case .http(let code):
            return "サーバーとの通信に失敗しました（\(code)）。"
        case .decoding:
            return "募集データの形式がアプリと一致しません。"
        case .network:
            return "通信できませんでした。インターネット接続を確認してください。"
        }
    }
}

enum AppMode {
    case demo
    case staging(URL)
    case invalid

    static func resolve(rawValue: String?) -> AppMode {
        let value = rawValue?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        guard !value.isEmpty else { return .demo }
        guard let parts = URLComponents(string: value),
              parts.scheme?.lowercased() == "https",
              let host = parts.host, !host.isEmpty,
              parts.user == nil, parts.password == nil,
              parts.query == nil, parts.fragment == nil,
              parts.path.isEmpty || parts.path == "/",
              let url = parts.url else {
            return .invalid
        }
        return .staging(url)
    }

    var label: String {
        switch self {
        case .demo: return "サンプルモード"
        case .staging: return "API接続モード"
        case .invalid: return "接続設定エラー"
        }
    }

    var explanation: String {
        switch self {
        case .demo: return "表示されている募集は動作確認用のサンプルです。実際のデータではありません。"
        case .staging(let url): return "\(url.host ?? "検証環境") の募集APIを読み取っています。書き込みは行いません。"
        case .invalid: return "接続先に有効なHTTPS URLが必要です。サンプルへ自動切替はしません。"
        }
    }

    func makeAPI() -> any ProjectAPI {
        switch self {
        case .demo: return MockProjectAPI()
        case .staging(let url): return LiveProjectAPI(baseURL: url)
        case .invalid: return InvalidProjectAPI()
        }
    }
}

private struct InvalidProjectAPI: ProjectAPI {
    func list(region: String?) async throws -> [Project] { throw ProjectAPIError.invalidConfiguration }
    func detail(id: String) async throws -> Project { throw ProjectAPIError.invalidConfiguration }
}

/// This client deliberately implements the public GET endpoints only.
struct LiveProjectAPI: ProjectAPI {
    let baseURL: URL
    let session: URLSession

    init(baseURL: URL, session: URLSession? = nil) {
        self.baseURL = baseURL
        if let session {
            self.session = session
        } else {
            let config = URLSessionConfiguration.ephemeral
            config.timeoutIntervalForRequest = 12
            config.timeoutIntervalForResource = 20
            config.requestCachePolicy = .reloadIgnoringLocalCacheData
            config.urlCache = nil
            config.httpCookieStorage = nil
            config.httpShouldSetCookies = false
            self.session = URLSession(configuration: config, delegate: NoRedirectDelegate(), delegateQueue: nil)
        }
    }

    func list(region: String?) async throws -> [Project] {
        if let region, !Prefecture.all.contains(region) {
            throw ProjectAPIError.invalidRequest
        }
        let response: ProjectListResponse = try await get(
            path: "/api/projects",
            query: region.map { [URLQueryItem(name: "region", value: $0)] }
        )
        return response.items
    }

    func detail(id: String) async throws -> Project {
        let allowed = CharacterSet.alphanumerics.union(CharacterSet(charactersIn: "-_"))
        guard !id.isEmpty, id.count <= 128,
              id.unicodeScalars.allSatisfy({ allowed.contains($0) }),
              let encoded = id.addingPercentEncoding(withAllowedCharacters: allowed) else {
            throw ProjectAPIError.invalidRequest
        }
        let response: ProjectDetailResponse = try await get(path: "/api/projects/\(encoded)")
        guard response.project.id == id else {
            throw ProjectAPIError.invalidResponse
        }
        return response.project
    }

    private func get<Response: Decodable>(path: String, query: [URLQueryItem]? = nil) async throws -> Response {
        guard case .staging = AppMode.resolve(rawValue: baseURL.absoluteString),
              var components = URLComponents(url: baseURL, resolvingAgainstBaseURL: false) else {
            throw ProjectAPIError.invalidConfiguration
        }
        components.percentEncodedPath = path
        components.queryItems = query
        guard let url = components.url else { throw ProjectAPIError.invalidRequest }

        var request = URLRequest(url: url)
        request.httpMethod = "GET"
        request.timeoutInterval = 12
        request.setValue("application/json", forHTTPHeaderField: "Accept")

        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await session.data(for: request)
        } catch {
            if Task.isCancelled || (error as? URLError)?.code == .cancelled {
                throw CancellationError()
            }
            throw ProjectAPIError.network
        }
        try Task.checkCancellation()
        guard let httpResponse = response as? HTTPURLResponse else { throw ProjectAPIError.invalidResponse }
        guard (200..<300).contains(httpResponse.statusCode) else {
            throw ProjectAPIError.http(httpResponse.statusCode)
        }
        do {
            return try JSONDecoder().decode(Response.self, from: data)
        } catch {
            throw ProjectAPIError.decoding
        }
    }
}

/// Do not follow redirects to unexpected hosts or non-HTTPS endpoints.
private final class NoRedirectDelegate: NSObject, URLSessionTaskDelegate {
    func urlSession(
        _ session: URLSession,
        task: URLSessionTask,
        willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest,
        completionHandler: @escaping (URLRequest?) -> Void
    ) {
        completionHandler(nil)
    }
}
