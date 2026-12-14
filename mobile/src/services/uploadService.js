import api from './api';

// Mesmos valores do enum MediaCategory do backend.
export const MediaCategory = {
  TrainerProfile: 1,
  TrainerLogo: 2,
  PublicBanner: 3,
  ProgressPhoto: 4,
  PostImage: 5,
  ExerciseImage: 6,
  CheckInPhoto: 7,
  ExerciseVideo: 8,
  PostVideo: 9,
  TransformationPhoto: 10,
};

export const uploadService = {
  // No React Native o arquivo é { uri, name, type } (ex.: vindo do expo-image-picker).
  upload: async (file, category, options = {}) => {
    const form = new FormData();
    form.append('file', file);
    form.append('category', String(category));
    if (options.studentId) form.append('studentId', options.studentId);
    if (options.isPublic !== undefined) form.append('isPublic', String(options.isPublic));
    return api.post('/media/upload', form, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 5 * 60 * 1000 });
  },
  delete: (id) => api.delete(`/media/${id}`),
};
