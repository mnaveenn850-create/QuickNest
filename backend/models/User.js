module.exports = (sequelize, DataTypes) => {
  const User = sequelize.define('User', {
    user_id: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
    full_name: { type: DataTypes.STRING(120), allowNull: false },
    // Unique indexes are NAMED to match the real database (see
    // database/migrations/005_users_index_cleanup.js). Do not change these to
    // `unique: true`: with sync({ alter: true }) Sequelize then adds another
    // identical index on every run. AUTO_SYNC_DB should stay off anyway.
    email: { type: DataTypes.STRING(150), allowNull: false, unique: 'uq_users_email', validate: { isEmail: true } },
    phone: { type: DataTypes.STRING(20), allowNull: false, unique: 'uq_users_phone' },
    password_hash: { type: DataTypes.STRING(255), allowNull: false },
    role: { type: DataTypes.ENUM('resident', 'admin', 'maintenance_staff'), allowNull: false },
    status: { type: DataTypes.ENUM('active', 'inactive', 'suspended'), allowNull: false, defaultValue: 'active' },
    staff_category: { type: DataTypes.STRING(60), allowNull: true },
    // "STF-" + zero-padded user_id, assigned by createUser inside the same
    // transaction as the user row. Unique by construction and by index.
    staff_code: { type: DataTypes.STRING(20), allowNull: true, unique: 'uq_users_staff_code' },
    last_login: { type: DataTypes.DATE, allowNull: true },
  }, {
    tableName: 'users',
    underscored: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at',
    defaultScope: {
      attributes: { exclude: ['password_hash'] },
    },
    scopes: {
      withPassword: { attributes: {} },
    },
  });

  return User;
};
