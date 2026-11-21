const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const User = require('./User')(sequelize, DataTypes);
const Apartment = require('./Apartment')(sequelize, DataTypes);
const ResidentApartment = require('./ResidentApartment')(sequelize, DataTypes);
const ComplaintCategory = require('./ComplaintCategory')(sequelize, DataTypes);
const Complaint = require('./Complaint')(sequelize, DataTypes);
const ComplaintHistory = require('./ComplaintHistory')(sequelize, DataTypes);
const ComplaintEvidence = require('./ComplaintEvidence')(sequelize, DataTypes);
const Notification = require('./Notification')(sequelize, DataTypes);
const NotificationPreference = require('./NotificationPreference')(sequelize, DataTypes);
const EmailLog = require('./EmailLog')(sequelize, DataTypes);
const PasswordResetToken = require('./PasswordResetToken')(sequelize, DataTypes);
const LoginOtp = require('./LoginOtp')(sequelize, DataTypes);
const AuditLog = require('./AuditLog')(sequelize, DataTypes);
const Announcement = require('./Announcement')(sequelize, DataTypes);
const ComplaintWorkLog = require('./ComplaintWorkLog')(sequelize, DataTypes);
const AnnouncementRead = require('./AnnouncementRead')(sequelize, DataTypes);
const AppSetting = require('./AppSetting')(sequelize, DataTypes);
const RecoveryRequest = require('./RecoveryRequest')(sequelize, DataTypes);
const RecoveryDelivery = require('./RecoveryDelivery')(sequelize, DataTypes);
const RecoveryPayment = require('./RecoveryPayment')(sequelize, DataTypes);
const RecoveryHistory = require('./RecoveryHistory')(sequelize, DataTypes);

// ---------------------------------------------------------------------
// Associations
// ---------------------------------------------------------------------

User.belongsToMany(Apartment, { through: ResidentApartment, foreignKey: 'user_id', otherKey: 'apartment_id' });
Apartment.belongsToMany(User, { through: ResidentApartment, foreignKey: 'apartment_id', otherKey: 'user_id' });
User.hasMany(ResidentApartment, { foreignKey: 'user_id' });
Apartment.hasMany(ResidentApartment, { foreignKey: 'apartment_id' });
ResidentApartment.belongsTo(User, { foreignKey: 'user_id' });
ResidentApartment.belongsTo(Apartment, { foreignKey: 'apartment_id' });

User.hasMany(Complaint, { foreignKey: 'resident_id', as: 'submittedComplaints' });
Complaint.belongsTo(User, { foreignKey: 'resident_id', as: 'resident' });

User.hasMany(Complaint, { foreignKey: 'assigned_staff_id', as: 'assignedComplaints' });
Complaint.belongsTo(User, { foreignKey: 'assigned_staff_id', as: 'assignedStaff' });

User.hasMany(Complaint, { foreignKey: 'verified_by', as: 'verifiedComplaints' });
Complaint.belongsTo(User, { foreignKey: 'verified_by', as: 'verifier' });

Apartment.hasMany(Complaint, { foreignKey: 'apartment_id' });
Complaint.belongsTo(Apartment, { foreignKey: 'apartment_id' });

ComplaintCategory.hasMany(Complaint, { foreignKey: 'category_id' });
Complaint.belongsTo(ComplaintCategory, { foreignKey: 'category_id', as: 'category' });

Complaint.hasMany(ComplaintHistory, { foreignKey: 'complaint_id', as: 'history' });
ComplaintHistory.belongsTo(Complaint, { foreignKey: 'complaint_id' });
User.hasMany(ComplaintHistory, { foreignKey: 'updated_by' });
ComplaintHistory.belongsTo(User, { foreignKey: 'updated_by', as: 'updater' });

Complaint.hasMany(ComplaintEvidence, { foreignKey: 'complaint_id', as: 'evidence' });
ComplaintEvidence.belongsTo(Complaint, { foreignKey: 'complaint_id' });
User.hasMany(ComplaintEvidence, { foreignKey: 'uploaded_by' });
ComplaintEvidence.belongsTo(User, { foreignKey: 'uploaded_by', as: 'uploader' });

User.hasMany(Notification, { foreignKey: 'user_id' });
Notification.belongsTo(User, { foreignKey: 'user_id' });
Complaint.hasMany(Notification, { foreignKey: 'complaint_id' });
Notification.belongsTo(Complaint, { foreignKey: 'complaint_id' });

User.hasOne(NotificationPreference, { foreignKey: 'user_id' });
NotificationPreference.belongsTo(User, { foreignKey: 'user_id' });

User.hasMany(EmailLog, { foreignKey: 'user_id' });
EmailLog.belongsTo(User, { foreignKey: 'user_id' });
Notification.hasMany(EmailLog, { foreignKey: 'notification_id' });
EmailLog.belongsTo(Notification, { foreignKey: 'notification_id' });

User.hasMany(PasswordResetToken, { foreignKey: 'user_id' });
PasswordResetToken.belongsTo(User, { foreignKey: 'user_id' });

User.hasMany(LoginOtp, { foreignKey: 'user_id' });
LoginOtp.belongsTo(User, { foreignKey: 'user_id' });

User.hasMany(AuditLog, { foreignKey: 'admin_id' });
AuditLog.belongsTo(User, { foreignKey: 'admin_id', as: 'admin' });

User.hasMany(Announcement, { foreignKey: 'admin_id' });
Announcement.belongsTo(User, { foreignKey: 'admin_id', as: 'admin' });

// Work-time tracking + announcement read tracking
Complaint.hasMany(ComplaintWorkLog, { foreignKey: 'complaint_id', as: 'workLogs' });
ComplaintWorkLog.belongsTo(Complaint, { foreignKey: 'complaint_id' });
User.hasMany(ComplaintWorkLog, { foreignKey: 'staff_id' });
ComplaintWorkLog.belongsTo(User, { foreignKey: 'staff_id', as: 'staff' });
Announcement.hasMany(AnnouncementRead, { foreignKey: 'announcement_id', as: 'reads' });
AnnouncementRead.belongsTo(Announcement, { foreignKey: 'announcement_id' });
User.hasMany(AnnouncementRead, { foreignKey: 'user_id' });
AnnouncementRead.belongsTo(User, { foreignKey: 'user_id' });
Announcement.belongsTo(User, { foreignKey: 'updated_by', as: 'editor' });

// Item recovery module
User.hasMany(RecoveryRequest, { foreignKey: 'resident_id', as: 'recoveryRequests' });
RecoveryRequest.belongsTo(User, { foreignKey: 'resident_id', as: 'resident' });
Apartment.hasMany(RecoveryRequest, { foreignKey: 'apartment_id' });
RecoveryRequest.belongsTo(Apartment, { foreignKey: 'apartment_id' });
RecoveryRequest.belongsTo(User, { foreignKey: 'verified_by', as: 'verifier' });
RecoveryRequest.hasOne(RecoveryDelivery, { foreignKey: 'recovery_request_id', as: 'delivery' });
RecoveryDelivery.belongsTo(RecoveryRequest, { foreignKey: 'recovery_request_id' });
RecoveryRequest.hasOne(RecoveryPayment, { foreignKey: 'recovery_request_id', as: 'payment' });
RecoveryPayment.belongsTo(RecoveryRequest, { foreignKey: 'recovery_request_id' });
RecoveryRequest.hasMany(RecoveryHistory, { foreignKey: 'recovery_request_id', as: 'history' });
RecoveryHistory.belongsTo(RecoveryRequest, { foreignKey: 'recovery_request_id' });
RecoveryHistory.belongsTo(User, { foreignKey: 'changed_by', as: 'changer' });
RecoveryRequest.hasMany(Notification, { foreignKey: 'recovery_request_id' });
Notification.belongsTo(RecoveryRequest, { foreignKey: 'recovery_request_id' });

module.exports = {
  sequelize,
  User,
  Apartment,
  ResidentApartment,
  ComplaintCategory,
  Complaint,
  ComplaintHistory,
  ComplaintEvidence,
  Notification,
  NotificationPreference,
  EmailLog,
  PasswordResetToken,
  LoginOtp,
  AuditLog,
  Announcement,
  ComplaintWorkLog,
  AnnouncementRead,
  AppSetting,
  RecoveryRequest,
  RecoveryDelivery,
  RecoveryPayment,
  RecoveryHistory,
};
