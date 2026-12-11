import { NextRequest, NextResponse } from "next/server";
import { removeAuthCookie } from "@/lib/auth/cookies";
import { authenticateRequest } from "@/lib/auth/middleware";
import { connectDB } from "@/lib/db/connection";
import { AuditLog, Driver, DutySession, LatestLocation, Vehicle } from "@/lib/db/models";
import { broadcastVehicleStatus } from "@/lib/socket/server";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (auth.user) {
      await connectDB();

      // If a driver logs out, end any active/interrupted duty session so they disappear from the live map
      if (auth.user.role === "driver") {
        const driver = await Driver.findOne({ userId: auth.user.userId });
        if (driver) {
          const activeSessions = await DutySession.find({
            driverId: driver._id,
            status: { $in: ["DUTY_ACTIVE", "DUTY_INTERRUPTED"] },
          });

          const endTime = new Date();
          for (const sess of activeSessions) {
            sess.status = "DUTY_COMPLETED";
            sess.endTime = endTime;
            sess.durationSeconds = Math.max(
              0,
              Math.floor((endTime.getTime() - sess.startTime.getTime()) / 1000)
            );
            await sess.save();

            await Vehicle.findByIdAndUpdate(sess.vehicleId, {
              assignedDriverId: null,
            });

            await LatestLocation.findOneAndUpdate(
              { vehicleId: sess.vehicleId },
              {
                trackingStatus: "NOT_ON_DUTY",
                dutySessionId: null,
              }
            );

            broadcastVehicleStatus({
              vehicleId: sess.vehicleId.toString(),
              trackingStatus: "NOT_ON_DUTY",
              dutyStatus: "NOT_ON_DUTY",
              lastSeen: endTime.toISOString(),
            });
          }

          await Driver.findByIdAndUpdate(driver._id, {
            status: "off_duty",
            currentDutySessionId: null,
            assignedVehicleId: null,
          });
        }
      }

      await AuditLog.create({
        userId: auth.user.userId,
        username: auth.user.username,
        action: "USER_LOGOUT",
        resourceType: "AUTH",
        resourceId: auth.user.userId,
        ipAddress: req.headers.get("x-forwarded-for") || "unknown",
        userAgent: req.headers.get("user-agent") || "unknown",
        timestamp: new Date(),
      });
    }

    await removeAuthCookie();
    return NextResponse.json({ success: true, message: "Logged out successfully" });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
