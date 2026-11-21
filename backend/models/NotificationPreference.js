module.exports = (sequelize, DataTypes) => {
  const NotificationPreference = sequelize.define('NotificationPreference', {
    user_id: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true },
    email_enabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    notify_status_change: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    notify_assignment: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    notify_resolution: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  }, {
    tableName: 'notification_preferences',
    underscored: true,
    timestamps: false,
  });

  return NotificationPreference;
};
