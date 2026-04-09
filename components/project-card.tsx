import Link from "next/link";
import { CommitmentGauge } from "@/components/commitment-gauge";
import { toProjectRegion } from "@/lib/projects/regions";
import { ProjectCardData } from "@/lib/types";

const statusLabel: Record<ProjectCardData["status"], string> = {
  open: "募集中",
  in_progress: "進行中",
  completed: "完了"
};

type ProjectCardProps = {
  project: ProjectCardData;
};

export function ProjectCard({ project }: ProjectCardProps) {
  const region = toProjectRegion(project);

  return (
    <Link
      href={`/projects/${project.id}`}
      className="group tap-feedback block overflow-hidden rounded-2xl bg-white shadow-card transition hover:-translate-y-1"
    >
      <div className="h-32 sm:h-40" style={{ background: project.cover }} />
      <div className="space-y-2.5 p-3 sm:space-y-3 sm:p-4">
        <div className="flex items-start justify-between gap-3">
          <h3 className="line-clamp-2 text-[15px] font-semibold text-ink sm:text-base">{project.title}</h3>
          <span className="shrink-0 rounded-full bg-ink px-2 py-1 text-[11px] font-medium text-paper sm:text-xs">{statusLabel[project.status]}</span>
        </div>

        <p className="line-clamp-2 text-[13px] text-ink/70 sm:text-sm">{project.summary}</p>

        <CommitmentGauge value={project.requiredCommitmentLevel} />

        <p className="text-[11px] font-medium text-ink/75 sm:text-xs">
          <span className="font-semibold">予算</span> ¥{project.budgetYen.toLocaleString("ja-JP")}
          <span className="mx-1 text-ink/35">・</span>
          <span className="font-semibold">締切</span> {project.deadline}
        </p>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-ink/80 sm:gap-2 sm:text-xs">
          <span className="rounded-full bg-coral/10 px-2 py-1 text-coral">地域 {region}</span>
          <span className="rounded-full bg-ink/10 px-2 py-1">{project.category}</span>
          {project.allowsAdvice ? <span className="rounded-full bg-mint px-2 py-1 text-paper">相談可</span> : null}
        </div>
      </div>
    </Link>
  );
}
