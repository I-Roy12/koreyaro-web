import Foundation
import SwiftUI

@MainActor
final class ProjectListModel: ObservableObject {
    enum Phase {
        case loading
        case loaded([Project])
        case failed(String)
    }

    @Published private(set) var phase: Phase = .loading
    private let api: any ProjectAPI
    private var latestRequest = UUID()

    init(api: any ProjectAPI) {
        self.api = api
    }

    func load(region: String?) async {
        let requestID = UUID()
        latestRequest = requestID
        phase = .loading
        do {
            let projects = try await api.list(region: region)
            guard !Task.isCancelled, latestRequest == requestID else { return }
            // Stable IDs prevent duplicate SwiftUI navigation/list identity.
            var seen = Set<String>()
            phase = .loaded(projects.filter { seen.insert($0.id).inserted })
        } catch {
            guard !Task.isCancelled, !(error is CancellationError), latestRequest == requestID else { return }
            phase = .failed(error.localizedDescription)
        }
    }
}

@MainActor
struct ProjectListView: View {
    let api: any ProjectAPI
    let mode: AppMode

    @StateObject private var model: ProjectListModel
    @State private var region = ""
    @State private var search = ""
    @State private var status: ProjectStatus? = nil
    @State private var showInfo = false

    init(api: any ProjectAPI, mode: AppMode) {
        self.api = api
        self.mode = mode
        _model = StateObject(wrappedValue: ProjectListModel(api: api))
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 17) {
                    ModeBanner(mode: mode)
                    VStack(alignment: .leading, spacing: 5) {
                        Text("みんなの募集")
                            .font(.title2.bold())
                        Text("やりたいことを見つけよう。")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                    }
                    filterBar
                    results
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 18)
                .frame(maxWidth: 660)
                .frame(maxWidth: .infinity)
            }
            .background(KoreyaroTheme.page)
            .navigationTitle("コレやろ！")
            .searchable(text: $search, prompt: "募集名・カテゴリ・地域")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        showInfo = true
                    } label: {
                        Image(systemName: "info.circle")
                    }
                    .accessibilityLabel("アプリについて")
                }
            }
            .navigationDestination(for: String.self) { id in
                ProjectDetailView(projectID: id, api: api, mode: mode)
            }
            .sheet(isPresented: $showInfo) { infoSheet }
            .refreshable { await model.load(region: requestedRegion) }
            .task(id: region) { await model.load(region: requestedRegion) }
        }
    }

    private var requestedRegion: String? {
        region.isEmpty ? nil : region
    }

    private var filterBar: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 10) {
                regionMenu
                statusMenu
            }
            VStack(alignment: .leading, spacing: 10) {
                regionMenu
                statusMenu
            }
        }
        .buttonStyle(.bordered)
    }

    private var regionMenu: some View {
        Menu {
            Picker("地域", selection: $region) {
                Text("全国").tag("")
                ForEach(Prefecture.all, id: \.self) { prefecture in
                    Text(prefecture).tag(prefecture)
                }
            }
        } label: {
            Label(region.isEmpty ? "全国" : region, systemImage: "mappin.and.ellipse")
        }
        .accessibilityLabel("地域：\(region.isEmpty ? "全国" : region)")
    }

    private var statusMenu: some View {
        Menu {
            Picker("募集状況", selection: $status) {
                Text("すべて").tag(nil as ProjectStatus?)
                ForEach([ProjectStatus.open, .inProgress, .completed]) { value in
                    Text(value.label).tag(Optional(value))
                }
            }
        } label: {
            Label(status?.label ?? "すべての状況", systemImage: "line.3.horizontal.decrease.circle")
        }
        .accessibilityLabel("募集状況：\(status?.label ?? "すべて")")
    }

    @ViewBuilder
    private var results: some View {
        switch model.phase {
        case .loading:
            ProgressView("募集を読み込み中…")
                .frame(maxWidth: .infinity, minHeight: 180)
        case .failed(let message):
            LoadFailureView(message: message) {
                Task { await model.load(region: requestedRegion) }
            }
            .frame(maxWidth: .infinity, minHeight: 240)
        case .loaded(let projects):
            let filtered = projects.filter { $0.matches(search, status: status) }
            if filtered.isEmpty {
                ContentUnavailableView {
                    Label("募集が見つかりません", systemImage: "magnifyingglass")
                } description: {
                    Text("地域やキーワード、募集状況を変更してみてください。")
                } actions: {
                    Button("絞り込みを解除") {
                        region = ""
                        search = ""
                        status = nil
                    }
                    .buttonStyle(.bordered)
                }
                .frame(maxWidth: .infinity, minHeight: 260)
            } else {
                Text("\(filtered.count)件の募集")
                    .font(.caption.weight(.medium))
                    .foregroundStyle(.secondary)
                LazyVStack(spacing: 14) {
                    ForEach(filtered) { project in
                        NavigationLink(value: project.id) {
                            ProjectCard(project: project)
                        }
                        .buttonStyle(.plain)
                        .accessibilityHint("募集の詳細を表示")
                    }
                }
            }
        }
    }

    private var infoSheet: some View {
        NavigationStack {
            List {
                Section("このバージョン") {
                    LabeledContent("開発段階", value: "閲覧専用 PoC")
                    LabeledContent("データ接続", value: mode.label)
                    Text(mode.explanation)
                        .foregroundStyle(.secondary)
                }
                Section("対応機能") {
                    Label("募集一覧・地域・検索・状態フィルタ", systemImage: "list.bullet")
                    Label("募集詳細・責任レベル・予算・締切", systemImage: "doc.text")
                }
                Section("未実装") {
                    Text("ログイン、投稿、応募、実行ルーム、通報・ブロック、相談・決済は後続の開発段階です。")
                        .foregroundStyle(.secondary)
                }
            }
            .navigationTitle("アプリについて")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("閉じる") { showInfo = false }
                }
            }
        }
    }
}
