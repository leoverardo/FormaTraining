import { useCallback, useEffect, useState } from 'react';

import { Loading, Screen } from '../../components/ui';
import { PhotoGallery } from '../../components/PhotoGallery';
import { progressService } from '../../services/progressService';
import { apiErrorMessage } from '../../services/api';
import { showAlert } from '../../utils/alert';

export default function StudentPhotosScreen() {
  const [photos, setPhotos] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const r = await progressService.getOwnPhotos();
      setPhotos(r.data.data || []);
    } catch (err) {
      showAlert('Fotos', apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  if (loading) return <Loading />;

  return (
    <Screen edges={[]} onRefresh={load}>
      <PhotoGallery
        photos={photos}
        onAdd={async (form) => { await progressService.addOwnPhoto(form); await load(); }}
        onDelete={async (pid) => { await progressService.deleteOwnPhoto(pid); setPhotos((prev) => prev.filter((p) => p.id !== pid)); }}
      />
    </Screen>
  );
}
