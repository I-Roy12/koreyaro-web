import Foundation
import XCTest
@testable import Koreyaro

final class ProjectAPITests: XCTestCase {
    private let sampleJSON = """
    {
      "id": "project-1",
      "title": "展示会を開く",
      "summary": "仲間を募集します",
      "category": "アート",
      "region": "神奈川県",
      "budgetYen": 30000,
      "deadline": "未設定",
      "requiredCommitmentLevel": 8,
      "status": "open",
      "allowsAdvice": true,
      "cover": "linear-gradient(135deg, #f46036, #f0a202)"
    }
    """

    override func tearDown() {
        StubURLProtocol.setHandler(nil)
        super.tearDown()
    }

    func testProjectDecodesFromExistingAPIContract() throws {
        let project = try JSONDecoder().decode(Project.self, from: Data(sampleJSON.utf8))
        XCTAssertEqual(project.id, "project-1")
        XCTAssertEqual(project.region, "神奈川県")
        XCTAssertEqual(project.deadline, "未設定")
        XCTAssertEqual(project.requiredCommitmentLevel, 8)
        XCTAssertEqual(project.status, .open)
        XCTAssertTrue(project.allowsAdvice)
    }

    func testUnknownStatusDoesNotBreakDecodingAndFractionalLevelsAreAccepted() throws {
        let json = sampleJSON
            .replacingOccurrences(of: "\"status\": \"open\"", with: "\"status\": \"archived\"")
            .replacingOccurrences(of: "\"requiredCommitmentLevel\": 8", with: "\"requiredCommitmentLevel\": 8.5")
        let project = try JSONDecoder().decode(Project.self, from: Data(json.utf8))
        XCTAssertEqual(project.status, .unknown)
        XCTAssertEqual(project.requiredCommitmentLevel, 8.5)
    }

    func testLocalSearchAndStatusFilter() throws {
        let project = try JSONDecoder().decode(Project.self, from: Data(sampleJSON.utf8))
        XCTAssertTrue(project.matches("展示会", status: .open))
        XCTAssertTrue(project.matches("  神奈川県 ", status: nil))
        XCTAssertFalse(project.matches("展示会", status: .completed))
        XCTAssertFalse(project.matches("存在しない", status: nil))
    }

    func testModeFailsClosedForInvalidConfiguration() {
        guard case .demo = AppMode.resolve(rawValue: "") else { return XCTFail("Blank value must be demo") }
        guard case .staging = AppMode.resolve(rawValue: "https://staging.example.com") else {
            return XCTFail("Valid HTTPS origin must be API mode")
        }
        for invalid in ["http://example.com", "https://example.com/path", "https://user:pass@example.com", "https://example.com/?key=x"] {
            guard case .invalid = AppMode.resolve(rawValue: invalid) else {
                return XCTFail("Invalid configuration must not silently use demo: \(invalid)")
            }
        }
    }

    func testMockUsesSameRegionAndDetailContracts() async throws {
        let api = MockProjectAPI()
        let all = try await api.list(region: nil)
        let regional = try await api.list(region: "神奈川県")
        XCTAssertEqual(Prefecture.all.count, 47)
        XCTAssertFalse(all.isEmpty)
        XCTAssertFalse(regional.isEmpty)
        XCTAssertTrue(regional.allSatisfy { $0.region == "神奈川県" })
        let first = try XCTUnwrap(regional.first)
        let detail = try await api.detail(id: first.id)
        XCTAssertEqual(detail, first)
        let empty = try await api.list(region: "沖縄県")
        XCTAssertTrue(empty.isEmpty)
    }

    func testLiveListUsesGETAndPercentEncodedRegion() async throws {
        let body = #"{"items":["# + sampleJSON + "]}"
        StubURLProtocol.setHandler { request in
            XCTAssertEqual(request.httpMethod, "GET")
            XCTAssertEqual(request.url?.path, "/api/projects")
            XCTAssertEqual(request.value(forHTTPHeaderField: "Accept"), "application/json")
            XCTAssertNil(request.value(forHTTPHeaderField: "Authorization"))
            let components = request.url.flatMap { URLComponents(url: $0, resolvingAgainstBaseURL: false) }
            XCTAssertEqual(components?.queryItems, [URLQueryItem(name: "region", value: "神奈川県")])
            return (200, Data(body.utf8))
        }
        let api = try makeAPI()
        let projects = try await api.list(region: "神奈川県")
        XCTAssertEqual(projects.count, 1)
        XCTAssertEqual(projects.first?.title, "展示会を開く")
    }

    func testLiveDetailUsesCorrectURLAndDecodesWrapper() async throws {
        let body = #"{"project":"# + sampleJSON + "}"
        StubURLProtocol.setHandler { request in
            XCTAssertEqual(request.httpMethod, "GET")
            XCTAssertEqual(request.url?.path, "/api/projects/project-1")
            XCTAssertNil(request.url?.query)
            return (200, Data(body.utf8))
        }
        let api = try makeAPI()
        let project = try await api.detail(id: "project-1")
        XCTAssertEqual(project.id, "project-1")
    }

    func testLiveHTTPErrorNeverReturnsMockData() async throws {
        StubURLProtocol.setHandler { _ in (503, Data(#"{"error":{"code":"UNAVAILABLE"}}"#.utf8)) }
        let api = try makeAPI()
        do {
            _ = try await api.list(region: nil)
            XCTFail("A server error must not look like success")
        } catch {
            XCTAssertEqual(error as? ProjectAPIError, .http(503))
        }
    }

    func testMalformedJSONIsAnExplicitError() async throws {
        StubURLProtocol.setHandler { _ in (200, Data("not JSON".utf8)) }
        let api = try makeAPI()
        do {
            _ = try await api.list(region: nil)
            XCTFail("Invalid data must not look like success")
        } catch {
            XCTAssertEqual(error as? ProjectAPIError, .decoding)
        }
    }

    func testInvalidRegionAndPathAreRejectedBeforeRequest() async throws {
        StubURLProtocol.setHandler { _ in
            XCTFail("Invalid input must not reach the network")
            return (500, Data())
        }
        let api = try makeAPI()
        do {
            _ = try await api.list(region: "invalid")
            XCTFail("Invalid region")
        } catch {
            XCTAssertEqual(error as? ProjectAPIError, .invalidRequest)
        }
        do {
            _ = try await api.detail(id: "../other")
            XCTFail("Invalid project identifier")
        } catch {
            XCTAssertEqual(error as? ProjectAPIError, .invalidRequest)
        }
    }

    private func makeAPI() throws -> LiveProjectAPI {
        let base = try XCTUnwrap(URL(string: "https://staging.example.com"))
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [StubURLProtocol.self]
        return LiveProjectAPI(baseURL: base, session: URLSession(configuration: config))
    }
}

private final class StubURLProtocol: URLProtocol {
    typealias Handler = (URLRequest) -> (Int, Data)
    private static let lock = NSLock()
    private static var handler: Handler?

    static func setHandler(_ value: Handler?) {
        lock.lock()
        defer { lock.unlock() }
        handler = value
    }

    private static func currentHandler() -> Handler? {
        lock.lock()
        defer { lock.unlock() }
        return handler
    }

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

    override func startLoading() {
        guard let handler = Self.currentHandler(), let url = request.url else {
            client?.urlProtocol(self, didFailWithError: URLError(.badServerResponse))
            return
        }
        let (status, data) = handler(request)
        guard let response = HTTPURLResponse(url: url, statusCode: status, httpVersion: "HTTP/1.1",
                                            headerFields: ["Content-Type": "application/json"]) else {
            client?.urlProtocol(self, didFailWithError: URLError(.badServerResponse))
            return
        }
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: data)
        client?.urlProtocolDidFinishLoading(self)
    }

    override func stopLoading() {}
}
