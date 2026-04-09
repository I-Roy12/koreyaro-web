import { ProjectRoomClient } from "@/components/project-room-client";
import { getCurrentUser } from "@/lib/auth/session";
import { ensureProjectRoom } from "@/lib/projects/mock-room-store";

type ProjectRoomPageProps = {
  params: Promise<{ id: string }>;
};

export default async function ProjectRoomPage({ params }: ProjectRoomPageProps) {
  const { id } = await params;
  const currentUser = await getCurrentUser();
  const initialRoom = await ensureProjectRoom(id);

  return <ProjectRoomClient projectId={id} initialRoom={initialRoom} currentUserId={currentUser?.id ?? null} />;
}
