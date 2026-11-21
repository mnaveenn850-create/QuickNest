const fs = require('fs');
const path = require('path');
const { Complaint, ComplaintEvidence } = require('../models');
const catchAsync = require('../utils/catchAsync');
const ApiError = require('../utils/ApiError');
const ApiResponse = require('../utils/ApiResponse');
const { notifyUser } = require('../utils/notify');

const EVIDENCE_STAGES = ['issue', 'verification', 'repair', 'completion'];

const discardUpload = (req) => { if (req.file && req.file.path) fs.unlink(req.file.path, () => {}); };

exports.uploadEvidence = catchAsync(async (req, res) => {
  try {
    return await storeEvidence(req, res);
  } catch (err) {
    // The file is saved by multer before we know the caller is allowed to attach it
    // (and before the database write); if anything fails, don't leave it behind.
    discardUpload(req);
    throw err;
  }
});

async function storeEvidence(req, res) {
  if (!req.file) throw new ApiError(400, 'A file is required');

  const complaint = await Complaint.findByPk(req.params.id);
  if (!complaint) throw new ApiError(404, 'Complaint not found');

  if (req.user.role === 'resident' && complaint.resident_id !== req.user.user_id) {
    throw new ApiError(403, 'You can only add evidence to your own complaints');
  }
  if (req.user.role === 'maintenance_staff' && complaint.assigned_staff_id !== req.user.user_id) {
    throw new ApiError(403, 'This complaint is not assigned to you');
  }

  const stageByRole = { resident: 'issue', maintenance_staff: 'repair', admin: 'verification' };
  const requestedStage = req.body.stage;
  if (requestedStage && !EVIDENCE_STAGES.includes(requestedStage)) {
    throw new ApiError(400, 'Validation failed', [{ field: 'stage', message: 'Unknown evidence stage' }], 'VALIDATION_ERROR');
  }

  const evidence = await ComplaintEvidence.create({
    complaint_id: complaint.complaint_id,
    uploaded_by: req.user.user_id,
    user_role: req.user.role,
    evidence_stage: requestedStage || stageByRole[req.user.role],
    file_name: path.basename(req.file.originalname).slice(0, 255),
    file_type: req.file.mimetype,
    file_size: req.file.size,
    file_path: `/uploads/${req.file.filename}`,
    description: req.body.description ? String(req.body.description).slice(0, 255) : null,
  });

  // Repair proof is the one direction that's actually news to someone who
  // isn't the uploader — the resident can't see the unit while work is
  // happening, so this is how they find out it was done.
  if (req.user.role === 'maintenance_staff') {
    await notifyUser({
      userId: complaint.resident_id,
      complaintId: complaint.complaint_id,
      type: 'evidence_uploaded',
      title: 'Repair evidence uploaded',
      message: `Staff uploaded photo/video proof of the repair for complaint ${complaint.complaint_code}.`,
    });
  }

  return ApiResponse.success(res, 201, 'Evidence uploaded', evidence);
}

exports.listEvidence = catchAsync(async (req, res) => {
  const complaint = await Complaint.findByPk(req.params.id);
  if (!complaint) throw new ApiError(404, 'Complaint not found');
  if (req.user.role === 'resident' && complaint.resident_id !== req.user.user_id) {
    throw new ApiError(403, 'You can only view your own complaints');
  }
  if (req.user.role === 'maintenance_staff' && complaint.assigned_staff_id !== req.user.user_id) {
    throw new ApiError(403, 'This complaint is not assigned to you');
  }
  const evidence = await ComplaintEvidence.findAll({
    where: { complaint_id: req.params.id },
    order: [['uploaded_at', 'ASC']],
  });
  return ApiResponse.success(res, 200, 'Evidence fetched', evidence);
});

exports.deleteEvidence = catchAsync(async (req, res) => {
  const evidence = await ComplaintEvidence.findByPk(req.params.evidenceId);
  if (!evidence) throw new ApiError(404, 'Evidence not found');

  if (req.user.role !== 'admin' && evidence.uploaded_by !== req.user.user_id) {
    throw new ApiError(403, 'You cannot delete evidence uploaded by someone else');
  }

  if (req.user.role !== 'admin') {
    const complaint = await Complaint.findByPk(evidence.complaint_id);
    if (complaint && ['Resident Confirmed', 'Closed'].includes(complaint.status)) {
      throw new ApiError(400, 'Evidence on a completed complaint can no longer be deleted');
    }
    if (req.user.role === 'maintenance_staff' && complaint && complaint.assigned_staff_id !== req.user.user_id) {
      throw new ApiError(403, 'This complaint is no longer assigned to you');
    }
  }

  const uploadsDir = path.join(__dirname, '..', 'uploads');
  const filePath = path.join(uploadsDir, path.basename(evidence.file_path || ''));
  await evidence.destroy();
  // Best-effort: remove the stored file; never delete outside uploads/.
  if (filePath.startsWith(uploadsDir + path.sep)) fs.unlink(filePath, () => {});
  return ApiResponse.success(res, 200, 'Evidence deleted');
});
