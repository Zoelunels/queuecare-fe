import { z } from "zod";

/** Response schemas mirror docs/api/API.md. Parsing at the edge turns contract drift into a clear error. */

export const Role = z.enum(["patient", "staff", "admin"]);
export type Role = z.infer<typeof Role>;

export const User = z.object({
  id: z.string(),
  email: z.string(),
  fullName: z.string(),
  role: Role,
  clinicIds: z.array(z.string()),
});
export type User = z.infer<typeof User>;

export const AuthResponse = z.object({ token: z.string(), user: User });

export const Clinic = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  address: z.string(),
  timezone: z.string(),
  queuePolicy: z.enum(["arrival", "appointment"]),
  checkinOpensMinutes: z.number(),
  checkinClosesMinutes: z.number(),
  cancelCutoffMinutes: z.number(),
  bookingHorizonDays: z.number(),
  active: z.boolean(),
});
export type Clinic = z.infer<typeof Clinic>;
export const ClinicDetail = Clinic.extend({ today: z.string() });

export const Doctor = z.object({
  id: z.string(),
  clinicId: z.string(),
  fullName: z.string(),
  specialty: z.string(),
  slotMinutes: z.number(),
  queuePrefix: z.string(),
  active: z.boolean(),
});
export type Doctor = z.infer<typeof Doctor>;

export const ScheduleBlock = z.object({ id: z.string().optional(), weekday: z.number(), startTime: z.string(), endTime: z.string() });
export type ScheduleBlock = z.infer<typeof ScheduleBlock>;

export const DoctorDetail = Doctor.extend({
  clinic: Clinic,
  schedule: z.array(ScheduleBlock),
  timeOff: z.array(z.object({ id: z.string(), localDate: z.string(), reason: z.string() })),
});
export type DoctorDetail = z.infer<typeof DoctorDetail>;

export const Slot = z.object({ startsAt: z.string(), endsAt: z.string(), available: z.boolean() });
export type Slot = z.infer<typeof Slot>;
export const SlotList = z.object({
  doctorId: z.string(),
  date: z.string(),
  timezone: z.string(),
  slotMinutes: z.number(),
  data: z.array(Slot),
});

export const AppointmentStatus = z.enum(["booked", "checked_in", "completed", "cancelled", "no_show"]);
export type AppointmentStatus = z.infer<typeof AppointmentStatus>;
export const QueueStatus = z.enum(["waiting", "called", "in_service", "completed", "skipped", "no_show", "cancelled"]);
export type QueueStatus = z.infer<typeof QueueStatus>;

export const Appointment = z.object({
  id: z.string(),
  status: AppointmentStatus,
  startsAt: z.string(),
  endsAt: z.string(),
  serviceDate: z.string(),
  reason: z.string(),
  cancelReason: z.string().nullable(),
  version: z.number(),
  clinic: z.object({ id: z.string(), name: z.string(), timezone: z.string() }),
  doctor: z.object({ id: z.string(), fullName: z.string(), specialty: z.string() }),
  patient: z.object({ id: z.string(), fullName: z.string() }),
  queue: z.object({ id: z.string(), ticketCode: z.string().nullable(), status: QueueStatus.nullable() }).nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Appointment = z.infer<typeof Appointment>;

export const TimelineItem = z.object({
  action: z.string(),
  at: z.string(),
  data: z.record(z.string(), z.unknown()),
  actor: z.string().nullable().optional(),
  actorRole: z.string().nullable().optional(),
});
export const AppointmentDetail = Appointment.extend({ timeline: z.array(TimelineItem) });
export type AppointmentDetail = z.infer<typeof AppointmentDetail>;

export const PatientQueue = z.object({
  appointmentId: z.string(),
  appointmentStatus: AppointmentStatus,
  serviceDate: z.string(),
  queue: z
    .object({
      ticketCode: z.string(),
      status: QueueStatus,
      peopleAhead: z.number().nullable(),
      checkedInAt: z.string(),
      calledAt: z.string().nullable(),
      finishedAt: z.string().nullable(),
    })
    .nullable(),
  nowServing: z.array(z.object({ ticketCode: z.string(), status: z.string() })),
  generatedAt: z.string(),
});
export type PatientQueue = z.infer<typeof PatientQueue>;

export const QueueEntry = z.object({
  id: z.string(),
  appointmentId: z.string(),
  ticketCode: z.string(),
  ticketNumber: z.number(),
  status: QueueStatus,
  patientName: z.string(),
  appointmentAt: z.string(),
  checkedInAt: z.string(),
  calledAt: z.string().nullable(),
  serviceStartedAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
  callCount: z.number(),
});
export type QueueEntry = z.infer<typeof QueueEntry>;

export const StaffQueue = z.object({
  doctorId: z.string(),
  serviceDate: z.string(),
  inService: z.array(QueueEntry),
  called: z.array(QueueEntry),
  waiting: z.array(QueueEntry.extend({ position: z.number() })),
  skipped: z.array(QueueEntry),
  finished: z.array(QueueEntry),
  counts: z.object({ notCheckedIn: z.number(), waiting: z.number(), completed: z.number(), noShow: z.number() }),
  generatedAt: z.string(),
});
export type StaffQueue = z.infer<typeof StaffQueue>;

export const Dashboard = z.object({
  clinicId: z.string(),
  date: z.string(),
  timezone: z.string(),
  appointments: z.record(z.string(), z.number()),
  noShowRate: z.number().nullable(),
  waitMinutes: z.object({ average: z.number().nullable(), max: z.number().nullable(), samples: z.number() }),
  serviceMinutes: z.object({ average: z.number().nullable(), samples: z.number() }),
  doctors: z.array(
    z.object({
      id: z.string(),
      fullName: z.string(),
      booked: z.number(),
      waiting: z.number(),
      completed: z.number(),
      noShow: z.number(),
      nowServing: z.string().nullable(),
    }),
  ),
});
export type Dashboard = z.infer<typeof Dashboard>;

export const Notification = z.object({
  id: z.string(),
  kind: z.string(),
  title: z.string(),
  body: z.string(),
  appointmentId: z.string().nullable(),
  readAt: z.string().nullable(),
  createdAt: z.string(),
});
export type Notification = z.infer<typeof Notification>;
export const NotificationList = z.object({ data: z.array(Notification), unread: z.number() });

export const AdminUser = z.object({
  id: z.string(),
  email: z.string(),
  fullName: z.string(),
  role: Role,
  active: z.boolean(),
  clinicIds: z.array(z.string()),
});
export type AdminUser = z.infer<typeof AdminUser>;

export const page = <T extends z.ZodType>(item: T) =>
  z.object({ data: z.array(item), page: z.object({ limit: z.number(), offset: z.number(), total: z.number() }) });

export const list = <T extends z.ZodType>(item: T) => z.object({ data: z.array(item) });

export const ApiErrorBody = z.object({
  error: z.object({ code: z.string(), message: z.string(), requestId: z.string().optional(), details: z.unknown().optional() }),
});
