import mongoose from "mongoose";
import User from "../models/User.js";
import Role from "../models/Role.js";
import { ensureDefaultRoles, resolveRoleDoc } from "../utils/roleUtils.js";
import { log } from "../utils/logger.js";

const sendError = (res, status, message) =>
  res.status(status).json({
    success: false,
    message
  });

const getUsers = async (_req, res) => {
  try {
    const users = await User.find().sort({ name: 1, _id: -1 });
    return res.status(200).json({
      success: true,
      data: users
    });
  } catch (error) {
    log("ERROR", `❗ ${error.message}`);
    return sendError(res, 500, "Failed to fetch users");
  }
};

const createUser = async (req, res) => {
  try {
    const { name, rfid_uid, role, status } = req.body;

    if (!name || !rfid_uid || !role) {
      return sendError(res, 400, "name, rfid_uid, and role are required");
    }

    await ensureDefaultRoles(Role);
    const roleDoc = await resolveRoleDoc(Role, role);
    if (!roleDoc) {
      return sendError(res, 400, `Role '${role}' not found`);
    }

    const user = await User.create({
      name: String(name).trim(),
      rfid_uid: String(rfid_uid).trim().toUpperCase(),
      role: String(roleDoc._id).trim(),
      status: status || "active"
    });

    return res.status(201).json({
      success: true,
      data: user
    });
  } catch (error) {
    if (error?.code === 11000) {
      return sendError(res, 409, "RFID UID already exists");
    }

    log("ERROR", `❗ ${error.message}`);
    return sendError(res, 500, "Failed to create user");
  }
};

const updateUser = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, rfid_uid, role, status } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return sendError(res, 400, "Invalid user id");
    }

    const updates = {};

    if (name !== undefined) updates.name = String(name).trim();
    if (rfid_uid !== undefined) updates.rfid_uid = String(rfid_uid).trim().toUpperCase();
    if (status !== undefined) updates.status = status;

    if (role !== undefined) {
      await ensureDefaultRoles(Role);
      const roleDoc = await resolveRoleDoc(Role, role);
      if (!roleDoc) {
        return sendError(res, 400, `Role '${role}' not found`);
      }
      updates.role = String(roleDoc._id).trim();
    }

    const user = await User.findByIdAndUpdate(id, { $set: updates }, { new: true, runValidators: true });
    if (!user) {
      return sendError(res, 404, "User not found");
    }

    return res.status(200).json({
      success: true,
      data: user
    });
  } catch (error) {
    if (error?.code === 11000) {
      return sendError(res, 409, "RFID UID already exists");
    }

    log("ERROR", `❗ ${error.message}`);
    return sendError(res, 500, "Failed to update user");
  }
};

const deleteUser = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return sendError(res, 400, "Invalid user id");
    }

    const user = await User.findByIdAndDelete(id);
    if (!user) {
      return sendError(res, 404, "User not found");
    }

    return res.status(200).json({
      success: true,
      data: user
    });
  } catch (error) {
    log("ERROR", `❗ ${error.message}`);
    return sendError(res, 500, "Failed to delete user");
  }
};

export { createUser, deleteUser, getUsers, updateUser };
