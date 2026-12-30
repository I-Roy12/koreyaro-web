import Foundation
import SwiftUI

enum KoreyaroTheme {
    static let mint = Color(red: 27 / 255.0, green: 153 / 255.0, blue: 139 / 255.0)
    static let coral = Color(red: 244 / 255.0, green: 96 / 255.0, blue: 54 / 255.0)
    static let amber = Color(red: 240 / 255.0, green: 162 / 255.0, blue: 2 / 255.0)
    static let page = Color(uiColor: .systemGroupedBackground)
    static let surface = Color(uiColor: .secondarySystemGroupedBackground)
}

struct ProjectCover: View {
    let project: Project
    var height: CGFloat = 108

    var body: some View {
        ZStack(alignment: .bottomLeading) {
            LinearGradient(
                colors: colors,
                startPoint: .topLeading,
                endPoint: .bottomTrailing
            )
            .overlay(alignment: .trailing) {
                Circle()
                    .strokeBorder(.white.opacity(0.20), lineWidth: 1)
                    .frame(width: 126, height: 126)
                    .offset(x: 30, y: 17)
                    .accessibilityHidden(true)
            }

            Text(project.category)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(.white)
                .padding(.horizontal, 12)
                .padding(.vertical, 7)
                .background(.black.opacity(0.32), in: Capsule())
                .padding(14)
        }
        .frame(height: height)
        .clipped()
        .accessibilityHidden(true)
    }

    private var colors: [Color] {
        let pattern = "#[0-9A-Fa-f]{6}"
        guard let regex = try? NSRegularExpression(pattern: pattern) else {
            return [KoreyaroTheme.mint, KoreyaroTheme.coral]
        }
        let matches = regex.matches(in: project.cover, range: NSRange(project.cover.startIndex..<project.cover.endIndex, in: project.cover))
        let parsed = matches.prefix(2).compactMap { match -> Color? in
            guard let range = Range(match.range, in: project.cover),
                  let rgb = UInt32(project.cover[range].dropFirst(), radix: 16) else { return nil }
            return Color(
                red: Double((rgb >> 16) & 255) / 255,
                green: Double((rgb >> 8) & 255) / 255,
                blue: Double(rgb & 255) / 255
            )
        }
        return parsed.count == 2 ? parsed : [KoreyaroTheme.mint, KoreyaroTheme.coral]
    }
}

struct StatusBadge: View {
    let status: ProjectStatus

    var body: some View {
        Text(status.label)
            .font(.caption.weight(.semibold))
            .padding(.horizontal, 9)
            .padding(.vertical, 5)
            .background(color.opacity(0.15), in: Capsule())
            .foregroundStyle(.primary)
    }

    private var color: Color {
        switch status {
        case .open: return KoreyaroTheme.mint
        case .inProgress: return KoreyaroTheme.amber
        case .completed, .unknown: return .secondary
        }
    }
}

struct CommitmentGauge: View {
    let project: Project

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text("責任レベル")
                    .font(.caption.weight(.medium))
                    .foregroundStyle(.secondary)
                Spacer()
                Text("\(project.commitmentText) / 10")
                    .font(.subheadline.monospacedDigit().weight(.semibold))
                    .foregroundStyle(.primary)
            }
            ProgressView(value: min(max(project.requiredCommitmentLevel, 0), 10), total: 10)
                .tint(project.requiredCommitmentLevel >= 8 ? KoreyaroTheme.coral : KoreyaroTheme.mint)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("責任レベル")
        .accessibilityValue("10段階中\(project.commitmentText)")
    }
}

struct ProjectCard: View {
    let project: Project

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            ProjectCover(project: project)
            VStack(alignment: .leading, spacing: 12) {
                HStack(alignment: .firstTextBaseline) {
                    Text(project.title)
                        .font(.headline.weight(.semibold))
                        .foregroundStyle(.primary)
                        .multilineTextAlignment(.leading)
                        .lineLimit(3)
                    Spacer(minLength: 8)
                    StatusBadge(status: project.status)
                }

                Text(project.summary)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.leading)
                    .lineLimit(2)

                CommitmentGauge(project: project)

                Divider()

                VStack(alignment: .leading, spacing: 8) {
                    Label(project.displayRegion, systemImage: "mappin.and.ellipse")
                    ViewThatFits(in: .horizontal) {
                        HStack(spacing: 15) {
                            budgetLabel
                            deadlineLabel
                        }
                        VStack(alignment: .leading, spacing: 8) {
                            budgetLabel
                            deadlineLabel
                        }
                    }
                }
                .font(.caption)
                .foregroundStyle(.secondary)
            }
            .padding(15)
        }
        .background(KoreyaroTheme.surface, in: RoundedRectangle(cornerRadius: 19))
        .clipShape(RoundedRectangle(cornerRadius: 19))
        .overlay {
            RoundedRectangle(cornerRadius: 19)
                .strokeBorder(Color.primary.opacity(0.08), lineWidth: 1)
        }
        .contentShape(RoundedRectangle(cornerRadius: 19))
        .accessibilityElement(children: .combine)
    }

    private var budgetLabel: some View {
        Label(project.budgetText, systemImage: "yensign.circle")
    }

    private var deadlineLabel: some View {
        Label(project.deadline, systemImage: "calendar")
    }
}

struct ModeBanner: View {
    let mode: AppMode

    var body: some View {
        HStack(alignment: .top, spacing: 8) {
            Image(systemName: "info.circle")
                .foregroundStyle(KoreyaroTheme.mint)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 4) {
                Text(mode.label)
                    .font(.caption.weight(.semibold))
                Text(mode.explanation)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            Spacer(minLength: 0)
        }
        .padding(12)
        .background(KoreyaroTheme.surface, in: RoundedRectangle(cornerRadius: 12))
    }
}

struct LoadFailureView: View {
    let message: String
    let retry: () -> Void

    var body: some View {
        ContentUnavailableView {
            Label("読み込みできませんでした", systemImage: "wifi.exclamationmark")
        } description: {
            Text(message)
        } actions: {
            Button("再試行", action: retry)
                .buttonStyle(.borderedProminent)
        }
    }
}
