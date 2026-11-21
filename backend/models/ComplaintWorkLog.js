module.exports = (sequelize, DataTypes) => sequelize.define('ComplaintWorkLog', {
  log_id: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
  complaint_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
  staff_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
  action: { type: DataTypes.ENUM('start', 'pause', 'resume', 'complete'), allowNull: false },
  reason: { type: DataTypes.STRING(255), allowNull: true },
}, {
  tableName: 'complaint_work_logs',
  underscored: true,
  createdAt: 'created_at',
  updatedAt: false,
});
