import User from "../models/User.js";
import Role from "../models/Role.js";
import Log from "../models/Log.js";

const createUser = async (req, res, next) => {
  try {
    const { name, rfid_uid, role, status } = req.body;

    if (!name || !rfid_uid || !role) {
      return res.status(400).json({ message: "name, rfid_uid, and role are required." });
    }

    const roleDoc = await Role.findById(role);

    if (!roleDoc) {
      return res.status(404).json({ message: `Role '${role}' not found.` });
    }

    const user = await User.create({
      name,
      rfid_uid,
      role: roleDoc._id,
      status: status || "active",
    });

    return res.status(201).json(user);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: "rfid_uid already exists." });
    }
    return next(error);
  }
};

const getUsers = async (_req, res, next) => {
  try {
    const users = await User.find().sort({ _id: -1 });
    return res.status(200).json(users);
  } catch (error) {
    return next(error);
  }
};

const getLogs = async (_req, res, next) => {
  try {
    const logs = await Log.find()
      .populate("user", "name rfid_uid")
      .sort({ timestamp: -1 })
      .limit(500);

    return res.status(200).json(logs);
  } catch (error) {
    return next(error);
  }
};

export { createUser, getUsers, getLogs };