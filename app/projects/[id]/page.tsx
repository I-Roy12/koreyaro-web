import { ProjectDetailClient } from "@/components/project-detail-client";
import { getProjectById } from "@/lib/projects/mock-project-store";

type ProjectDetailPageProps = {
  params: Promise<{ id: string }>;
};

export default async function ProjectDetailPage({ params }: ProjectDetailPageProps) {
  const { id } = await params;
  const project = await getProjectById(id);

  return <ProjectDetailClient projectId={id} initialProject={project} />;
}
