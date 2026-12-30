import Foundation
import SwiftUI

@MainActor
struct ProjectDetailView: View {
    let projectID: String
    let api: any ProjectAPI
    let mode: AppMode

    @State private var project: Project?
    @State private var errorMessage: String?
    @State private var loading = true
    @State private var retryID = UUID()

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                ModeBanner(mode: mode)

                if loading {
                    ProgressView("募集を読み込み中…")
                        .frame(maxWidth: .infinity, minHeight: 180)
                } else if let errorMessage {
                    LoadFailureView(message: errorMessage) { retryID = UUID() }
                        .frame(maxWidth: .infinity, minHeight: 240)
                } else if let project {
                    details(project)
                }
            }
            .padding(16)
            .frame(maxWidth: 660)
            .frame(maxWidth: .infinity)
        }
        .background(KoreyaroTheme.page)
        .navigationTitle("募集詳細")
        .navigationBarTitleDisplayMode(.inline)
        .task(id: retryID) { await load() }
    }

    private func details(_ project: Project) -> some View {
        VStack(alignment: .leading, spacing: 19) {
            ProjectCover(project: project, height: 160)
                .clipShape(RoundedRectangle(cornerRadius: 18))

            VStack(alignment: .leading, spacing: 12) {
                StatusBadge(status: project.status)
                Text(project.title)
                    .font(.title.bold())
                    .fixedSize(horizontal: false, vertical: true)
                Label("\(project.displayRegion)・\(project.category)", systemImage: "mappin.and.ellipse")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }
            VStack(alignment: .leading, spacing: 16) {
                CommitmentGauge(project: project)
                if project.requiredCommitmentLevel >= 8 {
                    Label("責任レベルの高い募集です。参加に必要な責任を確認しましょう。", systemImage: "exclamationmark.circle")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Divider()
                LabeledContent("予算", value: project.budgetText)
                Divider()
                LabeledContent("締切", value: project.deadline)
            }
            .padding(16)
            .background(KoreyaroTheme.surface, in: RoundedRectangle(cornerRadius: 16))

            VStack(alignment: .leading, spacing: 10) {
                Text("募集内容")
                    .font(.title3.weight(.semibold))
                Text(project.summary)
                    .font(.body)
                    .textSelection(.enabled)
                    .lineSpacing(5)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            .padding(16)
            .background(KoreyaroTheme.surface, in: RoundedRectangle(cornerRadius: 16))

            Label("現在は閲覧専用です。応募・投稿は今後のバージョンで追加します。", systemImage: "info.circle")
                .font(.footnote)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func load() async {
        loading = true
        errorMessage = nil
        project = nil
        do {
            let result = try await api.detail(id: projectID)
            guard !Task.isCancelled else { return }
            project = result
            loading = false
        } catch {
            guard !Task.isCancelled, !(error is CancellationError) else { return }
            errorMessage = error.localizedDescription
            loading = false
        }
    }
}
