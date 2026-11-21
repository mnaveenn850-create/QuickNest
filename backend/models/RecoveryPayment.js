module.exports = (sequelize, DataTypes) => sequelize.define('RecoveryPayment', {
  id: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
  recovery_request_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, unique: true },
  amount: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
  payment_status: {
    type: DataTypes.ENUM('Payment Pending', 'Payment Initiated', 'Payment Completed', 'Payment Failed', 'Refunded'),
    allowNull: false,
    defaultValue: 'Payment Pending',
  },
  payment_reference: { type: DataTypes.STRING(100), allowNull: true },
  failure_reason: { type: DataTypes.STRING(255), allowNull: true },
  confirmed_by: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
  paid_at: { type: DataTypes.DATE, allowNull: true },
}, {
  tableName: 'item_recovery_payment',
  underscored: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at',
});
