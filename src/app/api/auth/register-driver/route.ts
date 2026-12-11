import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db/connection";
import { User, Driver, Vehicle, AuditLog } from "@/lib/db/models";
import { signToken } from "@/lib/auth/jwt";
import { setAuthCookie } from "@/lib/auth/cookies";
import bcrypt from "bcryptjs";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { driverName, phone, driverNo, ferryNo } = body;

    const cleanName = (driverName || "").trim();
    const cleanPhone = (phone || "").trim();
    const cleanDriverNo = (driverNo || "").trim().toUpperCase();
    const cleanFerryNo = (ferryNo || "").trim().toUpperCase();

    if (!cleanName || !cleanPhone || !cleanDriverNo) {
      return NextResponse.json(
        { error: "Driver Name, Phone No, and Driver No are required." },
        { status: 400 }
      );
    }

    await connectDB();

    // Check if Driver No already exists
    const existingDriver = await Driver.findOne({ employeeId: cleanDriverNo });
    if (existingDriver) {
      return NextResponse.json(
        { error: `Driver No ${cleanDriverNo} is already registered. Please use Driver Login.` },
        { status: 409 }
      );
    }

    // Create unique username & email for the driver account
    const safeSlug = cleanDriverNo.toLowerCase().replace(/[^a-z0-9_-]/g, "");
    const existingUser = await User.findOne({ username: `drv_${safeSlug}` });
    const username = existingUser
      ? `drv_${safeSlug}_${Math.floor(Math.random() * 900 + 100)}`
      : `drv_${safeSlug}`;

    const passwordHash = await bcrypt.hash("driver123", 10);

    const user = await User.create({
      username,
      email: `${username}@hipg.lk`,
      passwordHash,
      fullName: cleanName,
      phone: cleanPhone,
      role: "driver",
      active: true,
    });

    // Optional default Ferry No linkage
    let assignedVehicleId = null;
    if (cleanFerryNo) {
      let vehicle = await Vehicle.findOne({ vehicleNumber: cleanFerryNo });
      if (!vehicle) {
        vehicle = await Vehicle.create({
          vehicleNumber: cleanFerryNo,
          type: "terminal_tractor",
          makeModel: `Port Ferry (${cleanFerryNo})`,
          licensePlate: `HIPG-${cleanFerryNo}`,
          status: "active",
          maxSpeedKmh: 45,
        });
      }
      assignedVehicleId = vehicle._id;
    }

    const driver = await Driver.create({
      userId: user._id,
      employeeId: cleanDriverNo,
      licenseNumber: "DL-STANDARD",
      licenseExpiry: new Date("2030-01-01"),
      assignedVehicleId,
      status: "available",
    });

    const tokenPayload = {
      userId: user._id.toString(),
      username: user.username,
      email: user.email,
      fullName: user.fullName,
      role: "driver" as const,
      driverId: driver._id.toString(),
      assignedVehicleId: assignedVehicleId ? assignedVehicleId.toString() : undefined,
    };

    const token = signToken(tokenPayload);
    await setAuthCookie(token);

    await AuditLog.create({
      userId: user._id,
      username: user.username,
      action: "DRIVER_REGISTER",
      resourceType: "AUTH",
      resourceId: user._id.toString(),
      details: {
        driverName: cleanName,
        driverNo: cleanDriverNo,
        phone: cleanPhone,
        ferryNo: cleanFerryNo || null,
      },
      ipAddress: req.headers.get("x-forwarded-for") || "unknown",
      userAgent: req.headers.get("user-agent") || "unknown",
      timestamp: new Date(),
    });

    return NextResponse.json(
      {
        success: true,
        user: tokenPayload,
        driverNo: cleanDriverNo,
        ferryNo: cleanFerryNo,
        redirect: "/driver",
        token,
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error("Driver register error:", error);
    return NextResponse.json(
      { error: "Registration failed", details: error.message },
      { status: 500 }
    );
  }
}

