module.exports = (sequelize, DataTypes) => {
  const Notification = sequelize.define('Notification', {
    notification_id: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
    user_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    complaint_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
    recovery_request_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
    notification_type: { type: DataTypes.STRING(50), allowNull: false },
    title: { type: DataTypes.STRING(150), allowNull: false },
    message: { type: DataTypes.STRING(500), allowNull: false },
    priority: { type: DataTypes.ENUM('normal', 'high', 'emergency'), allowNull: false, defaultValue: 'normal' },
    is_read: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    read_at: { type: DataTypes.DATE, allowNull: true },
  }, {
    tableName: 'notifications',
    underscored: true,
    createdAt: 'created_at',
    updatedAt: false,
  });

  return Notification;
};
