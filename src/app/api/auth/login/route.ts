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
    const { loginType, driverName, driverNo, ferryNo, username, password } = body;

    await connectDB();

    // ==========================================
    // 1. DRIVER LOGIN MODE
    // ==========================================
    if (loginType === "driver" || (!username && (driverName || driverNo))) {
      const cleanName = (driverName || "").trim();
      const cleanDriverNo = (driverNo || "").trim().toUpperCase();
      const cleanFerryNo = (ferryNo || "").trim().toUpperCase();

      if (!cleanName && !cleanDriverNo) {
        return NextResponse.json(
          { error: "Driver Name and Driver No are required." },
          { status: 400 }
        );
      }

      let driver = cleanDriverNo
        ? await Driver.findOne({ employeeId: cleanDriverNo })
        : null;
      let user = driver ? await User.findById(driver.userId) : null;

      if (!user && cleanName) {
        const slug = cleanName.toLowerCase().replace(/[^a-z0-9]/g, "") || "driver";
        user = await User.findOne({
          $or: [
            { fullName: { $regex: new RegExp(`^${cleanName}$`, "i") }, role: "driver" },
            { username: slug, role: "driver" },
          ],
        });
        if (user) {
          driver = await Driver.findOne({ userId: user._id });
        }
      }

      // If driver hasn't registered yet, auto-create profile so login is frictionless
      if (!user) {
        const finalDriverNo = cleanDriverNo || `DRV-${Math.floor(Math.random() * 9000 + 1000)}`;
        const slug = (cleanName || finalDriverNo).toLowerCase().replace(/[^a-z0-9]/g, "") || "driver";
        const uniqueUsername = `${slug}_${Math.floor(Math.random() * 900 + 100)}`;
        const defaultHash = await bcrypt.hash("driver123", 10);

        user = await User.create({
          username: uniqueUsername,
          email: `${uniqueUsername}@hipg.lk`,
          passwordHash: defaultHash,
          fullName: cleanName || finalDriverNo,
          role: "driver",
          active: true,
        });

        driver = await Driver.create({
          userId: user._id,
          employeeId: finalDriverNo,
          licenseNumber: "DL-STANDARD",
          licenseExpiry: new Date("2030-01-01"),
          status: "available",
        });
      } else if (cleanName && user.fullName !== cleanName) {
        user.fullName = cleanName;
        await user.save();
      }

      // Link today's Ferry No to the driver if provided
      let assignedVehicleId = driver?.assignedVehicleId;
      if (cleanFerryNo && driver) {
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
        driver.assignedVehicleId = vehicle._id;
        await driver.save();
      }

      const tokenPayload = {
        userId: user._id.toString(),
        username: user.username,
        email: user.email,
        fullName: user.fullName,
        role: "driver" as const,
        driverId: driver ? driver._id.toString() : undefined,
        assignedVehicleId: assignedVehicleId ? assignedVehicleId.toString() : undefined,
      };

      const token = signToken(tokenPayload);
      await setAuthCookie(token);

      await AuditLog.create({
        userId: user._id,
        username: user.username,
        action: "DRIVER_SIGNIN",
        resourceType: "AUTH",
        resourceId: user._id.toString(),
        details: {
          driverName: user.fullName,
          driverNo: driver?.employeeId || cleanDriverNo,
          ferryNo: cleanFerryNo || null,
        },
        ipAddress: req.headers.get("x-forwarded-for") || "unknown",
        userAgent: req.headers.get("user-agent") || "unknown",
        timestamp: new Date(),
      });

      return NextResponse.json({
        success: true,
        user: tokenPayload,
        driverNo: driver?.employeeId || cleanDriverNo,
        ferryNo: cleanFerryNo,
        redirect: "/driver",
        token,
      });
    }

    // ==========================================
    // 2. ADMINISTRATOR LOGIN MODE
    // ==========================================
    const cleanUsername = (username || "").toLowerCase().trim();
    if (!cleanUsername || !password) {
      return NextResponse.json(
        { error: "Username and password are required for Administrator sign-in" },
        { status: 400 }
      );
    }

    let user = await User.findOne({
      $or: [{ username: cleanUsername }, { email: cleanUsername }],
      active: true,
    });

    // Ensure default admin credentials (admin / Hipg0701) always work
    if (cleanUsername === "admin" && password === "Hipg0701") {
      const newHash = await bcrypt.hash("Hipg0701", 10);
      if (!user) {
        user = await User.create({
          username: "admin",
          email: "admin@hipg.lk",
          passwordHash: newHash,
          fullName: "KHD Chathuranga",
          role: "admin",
          active: true,
        });
      } else {
        const matchesCurrent = await user.comparePassword("Hipg0701");
        if (!matchesCurrent) {
          user.passwordHash = newHash;
          await user.save();
        }
      }
    }

    if (!user) {
      return NextResponse.json(
        { error: "Invalid username or password" },
        { status: 401 }
      );
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return NextResponse.json(
        { error: "Invalid username or password" },
        { status: 401 }
      );
    }

    const tokenPayload = {
      userId: user._id.toString(),
      username: user.username,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
    };

    const token = signToken(tokenPayload);
    await setAuthCookie(token);

    await AuditLog.create({
      userId: user._id,
      username: user.username,
      action: "ADMIN_LOGIN",
      resourceType: "AUTH",
      resourceId: user._id.toString(),
      ipAddress: req.headers.get("x-forwarded-for") || "unknown",
      userAgent: req.headers.get("user-agent") || "unknown",
      timestamp: new Date(),
    });

    return NextResponse.json({
      success: true,
      user: tokenPayload,
      redirect: "/dashboard",
      token,
    });
  } catch (error: any) {
    console.error("Login error:", error);
    return NextResponse.json(
      { error: "Internal server error", details: error.message },
      { status: 500 }
    );
  }
}
