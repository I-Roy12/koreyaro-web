import { ProjectApplicationsClient } from "@/components/project-applications-client";
import { getRequiredCommitmentLevel, listApplications } from "@/lib/projects/mock-application-store";

type ProjectApplicationsPageProps = {
  params: Promise<{ id: string }>;
};

export default async function ProjectApplicationsPage({ params }: ProjectApplicationsPageProps) {
  const { id } = await params;
  const [requiredCommitmentLevel, items] = await Promise.all([getRequiredCommitmentLevel(id), listApplications(id)]);

  return <ProjectApplicationsClient projectId={id} initialData={{ requiredCommitmentLevel, items }} />;
}
