import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();
crons.interval("delete expired voice takes", { hours: 1 }, internal.recordings.purgeExpired, {});
crons.interval("delete unattached uploads", { hours: 6 }, internal.recordings.purgeOrphans, {});
crons.interval("take down stale walls", { hours: 24 }, internal.cleanup.staleRooms, {});
export default crons;
