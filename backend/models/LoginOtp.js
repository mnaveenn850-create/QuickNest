module.exports = (sequelize, DataTypes) => {
  const LoginOtp = sequelize.define('LoginOtp', {
    otp_id: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
    user_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    code_hash: { type: DataTypes.STRING(255), allowNull: false },
    expires_at: { type: DataTypes.DATE, allowNull: false },
    attempts: { type: DataTypes.TINYINT.UNSIGNED, allowNull: false, defaultValue: 0 },
    used: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  }, {
    tableName: 'login_otps',
    underscored: true,
    createdAt: 'created_at',
    updatedAt: false,
  });

  return LoginOtp;
};
