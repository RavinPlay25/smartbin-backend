const ROLE_ALIASES = {
  admin: "admin",
  supervisor: "supervisor",
  super_user: "supervisor",
  collector: "garbage_collector",
  garbagecollector: "garbage_collector",
  garbage_collector: "garbage_collector",
  garbage_collector_staff: "garbage_collector",
  waste_collector: "garbage_collector",
  wastecollector: "garbage_collector",
  garbagecollectorstaff: "garbage_collector"
};

const DEFAULT_ROLE_PERMISSIONS = {
  admin: ["toggle_service_mode"],
  supervisor: ["toggle_service_mode"],
  garbage_collector: ["toggle_service_mode"]
};

const normalizeRoleToken = (value) => {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_")
    .replace(/_+/g, "_");
};

const canonicalizeRole = (value) => {
  const normalized = normalizeRoleToken(value);
  return ROLE_ALIASES[normalized] || normalized;
};

const resolveRoleDoc = async (RoleModel, roleInput) => {
  const rawRole = String(roleInput || "").trim();
  if (!rawRole) return null;

  const candidates = new Set();
  const normalized = normalizeRoleToken(rawRole);
  const canonical = canonicalizeRole(rawRole);

  candidates.add(rawRole);
  candidates.add(normalized);
  candidates.add(canonical);
  candidates.add(normalized.replace(/_/g, ""));
  candidates.add(canonical.replace(/_/g, ""));

  Object.entries(ROLE_ALIASES).forEach(([aliasKey, canonicalValue]) => {
    if (canonicalValue === canonical) {
      candidates.add(aliasKey);
      candidates.add(aliasKey.replace(/_/g, ""));
    }
  });

  for (const candidate of candidates) {
    const doc = await RoleModel.findById(candidate);
    if (doc) return doc;
  }

  const regexCandidates = [...candidates].map((candidate) => {
    const escaped = candidate.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return escaped.replace(/_/g, "[_\\s-]?");
  });

  const regex = new RegExp(`^(${regexCandidates.join("|")})$`, "i");
  return RoleModel.findOne({ _id: { $regex: regex } });
};

const ensureDefaultRoles = async (RoleModel) => {
  const defaultRoleIds = Object.keys(DEFAULT_ROLE_PERMISSIONS);
  const existing = await RoleModel.find({ _id: { $in: defaultRoleIds } }, { _id: 1 }).lean();
  const existingIds = new Set(existing.map((row) => String(row._id)));

  const missing = defaultRoleIds.filter((roleId) => !existingIds.has(roleId));
  if (missing.length === 0) {
    return;
  }

  for (const roleId of missing) {
    await RoleModel.collection.updateOne(
      { _id: roleId },
      {
        $setOnInsert: {
          _id: roleId,
          permissions: DEFAULT_ROLE_PERMISSIONS[roleId],
          name: roleId
        }
      },
      { upsert: true }
    );
  }
};

export { canonicalizeRole, ensureDefaultRoles, normalizeRoleToken, resolveRoleDoc };
