export type ProjectRoomTaskStatus = "todo" | "doing" | "done";

export type ProjectRoomTask = {
  id: string;
  projectId: string;
  title: string;
  description?: string;
  assigneeName?: string;
  status: ProjectRoomTaskStatus;
  dueDate?: string;
  createdAt: string;
  updatedAt: string;
};

export type ProjectRoomMessage = {
  id: string;
  projectId: string;
  senderName: string;
  body: string;
  createdAt: string;
};

export type ProjectRoomAvailabilitySlot = {
  id: string;
  projectId: string;
  userId: string;
  userName: string;
  dayOfWeek: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  startHour: number;
  endHour: number;
  createdAt: string;
  updatedAt: string;
};

export type ProjectRoom = {
  projectId: string;
  title: string;
  tasks: ProjectRoomTask[];
  messages: ProjectRoomMessage[];
  availabilitySlots: ProjectRoomAvailabilitySlot[];
  updatedAt: string;
};
