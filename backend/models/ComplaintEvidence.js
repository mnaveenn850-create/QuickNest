module.exports = (sequelize, DataTypes) => {
  const ComplaintEvidence = sequelize.define('ComplaintEvidence', {
    evidence_id: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
    complaint_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    uploaded_by: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    user_role: { type: DataTypes.ENUM('resident', 'maintenance_staff', 'admin'), allowNull: false },
    evidence_stage: {
      type: DataTypes.ENUM('issue', 'verification', 'repair', 'completion'),
      allowNull: false,
      defaultValue: 'issue',
    },
    file_name: { type: DataTypes.STRING(255), allowNull: false },
    file_type: { type: DataTypes.STRING(50), allowNull: false },
    file_size: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    file_path: { type: DataTypes.STRING(500), allowNull: false },
    description: { type: DataTypes.STRING(255), allowNull: true },
  }, {
    tableName: 'complaint_evidence',
    underscored: true,
    createdAt: 'uploaded_at',
    updatedAt: false,
  });

  return ComplaintEvidence;
};
