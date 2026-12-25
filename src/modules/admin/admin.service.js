import { prisma } from "../../config/db.js";

const ALLOWED_ROLES = ["CUSTOMER", "OWNER", "ADMIN"];

export async function getAdminUsers({ role, search }) {
  const where = {};

  if (role && ALLOWED_ROLES.includes(String(role).toUpperCase())) {
    where.role = String(role).toUpperCase();
  }

  if (search && String(search).trim()) {
    const q = String(search).trim();
    where.OR = [
      { name: { contains: q, mode: "insensitive" } },
      { email: { contains: q, mode: "insensitive" } },
    ];
  }

  const users = await prisma.user.findMany({
    where,
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      isBlocked: true,
      createdAt: true,
      _count: {
        select: {
          customerBookings: true,
          ownerBookings: true,
          vehicles: true,
        },
      },
    },
  });

  return users.map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    status: u.isBlocked ? "Blocked" : "Active",
    tripsOrFleet:
      u.role === "OWNER"
        ? u._count.vehicles
        : u._count.customerBookings,
    joinedAt: u.createdAt.toISOString().slice(0, 10),
  }));
}

export async function updateUserRole(userId, role) {
  const nextRole = String(role || "").toUpperCase();
  if (!ALLOWED_ROLES.includes(nextRole)) {
    const err = new Error("Invalid role value.");
    err.statusCode = 400;
    throw err;
  }

  const user = await prisma.user.update({
    where: { id: userId },
    data: { role: nextRole },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      isBlocked: true,
      createdAt: true,
    },
  });

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.isBlocked ? "Blocked" : "Active",
    joinedAt: user.createdAt.toISOString().slice(0, 10),
  };
}

export async function updateUserStatus(userId, status) {
  if (status !== "Active" && status !== "Blocked") {
    const err = new Error("Invalid status value.");
    err.statusCode = 400;
    throw err;
  }

  const isBlocked = status === "Blocked";

  const user = await prisma.user.update({
    where: { id: userId },
    data: { isBlocked },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      isBlocked: true,
      createdAt: true,
    },
  });

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.isBlocked ? "Blocked" : "Active",
    joinedAt: user.createdAt.toISOString().slice(0, 10),
  };
}

export async function deleteUserById(id) {
  const existing = await prisma.user.findUnique({ where: { id } });
  if (!existing) {
    const err = new Error("User not found");
    err.code = "P2025";
    throw err;
  }

  return prisma.user.delete({ where: { id } });
}