import mongoose from 'mongoose';

const columnSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    type: { type: String, enum: ['string', 'number', 'date', 'unknown'], default: 'unknown' },
  },
  { _id: false },
);

const datasetSchema = new mongoose.Schema(
  {
    filename: { type: String, required: true },
    columns: [columnSchema],
    rows: { type: [mongoose.Schema.Types.Mixed], default: [] },
    rowCount: { type: Number, default: 0 },
  },
  { timestamps: true },
);

export const Dataset = mongoose.model('Dataset', datasetSchema);
