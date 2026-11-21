module.exports = (sequelize, DataTypes) => {
  const ComplaintCategory = sequelize.define('ComplaintCategory', {
    category_id: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
    name: { type: DataTypes.STRING(60), allowNull: false, unique: true },
    description: { type: DataTypes.STRING(255), allowNull: true },
    is_active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  }, {
    tableName: 'complaint_categories',
    underscored: true,
    timestamps: false,
  });

  return ComplaintCategory;
};
