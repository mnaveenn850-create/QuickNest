const { AuditLog } = require('../models');

async function logAdminAction({ adminId, action, targetType, targetId, details = null }) {
  await AuditLog.create({ admin_id: adminId, action, target_type: targetType, target_id: targetId, details });
}

module.exports = { logAdminAction };
