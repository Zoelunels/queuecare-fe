import type { AppointmentStatus, QueueStatus } from "./api/schemas";

export const APPOINTMENT_LABEL: Record<AppointmentStatus, string> = {
  booked: "Booked",
  checked_in: "Checked in",
  completed: "Completed",
  cancelled: "Cancelled",
  no_show: "No-show",
};

export const QUEUE_LABEL: Record<QueueStatus, string> = {
  waiting: "Waiting",
  called: "Called",
  in_service: "With doctor",
  completed: "Done",
  skipped: "Missed call",
  no_show: "No-show",
  cancelled: "Left queue",
};

export const STATUS_TONE: Record<string, string> = {
  booked: "bg-sky-50 text-sky-800 ring-sky-200",
  checked_in: "bg-amber-50 text-amber-800 ring-amber-200",
  waiting: "bg-amber-50 text-amber-800 ring-amber-200",
  called: "bg-violet-50 text-violet-800 ring-violet-200",
  in_service: "bg-brand-50 text-brand-800 ring-brand-100",
  completed: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  cancelled: "bg-slate-100 text-slate-600 ring-slate-200",
  no_show: "bg-red-50 text-red-700 ring-red-200",
  skipped: "bg-orange-50 text-orange-800 ring-orange-200",
};

export const TIMELINE_LABEL: Record<string, string> = {
  "appointment.booked": "Booked",
  "appointment.rescheduled": "Rescheduled",
  "appointment.cancelled": "Cancelled",
  "appointment.checked_in": "Checked in",
  "appointment.no_show": "Marked no-show",
  "queue.call": "Called in",
  "queue.start": "Consultation started",
  "queue.complete": "Visit completed",
  "queue.skip": "Missed the call",
  "queue.requeue": "Back in the queue",
  "queue.no_show": "Marked no-show",
};
