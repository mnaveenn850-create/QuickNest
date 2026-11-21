module.exports = (sequelize, DataTypes) => {
  const EmailLog = sequelize.define('EmailLog', {
    email_log_id: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
    user_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    notification_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
    email_address: { type: DataTypes.STRING(150), allowNull: false },
    subject: { type: DataTypes.STRING(200), allowNull: false },
    status: { type: DataTypes.ENUM('sent', 'failed', 'pending'), allowNull: false, defaultValue: 'pending' },
    error_message: { type: DataTypes.STRING(500), allowNull: true },
    // The SMTP provider's id for a message it accepted (NULL for failed/older rows).
    message_id: { type: DataTypes.STRING(255), allowNull: true },
    sent_at: { type: DataTypes.DATE, allowNull: true },
  }, {
    tableName: 'email_logs',
    underscored: true,
    createdAt: 'created_at',
    updatedAt: false,
  });

  return EmailLog;
};
