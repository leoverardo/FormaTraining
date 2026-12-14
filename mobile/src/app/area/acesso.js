import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { AlertCircle, CheckCircle, XCircle } from 'lucide-react-native';
import { Card, Loading, Screen, Txt } from '../../components/ui';
import { studentAreaService } from '../../services/studentAreaService';
import { useTheme } from '../../theme/theme';

export default function StudentAccessScreen() {
  const t = useTheme();
  const [access, setAccess] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    studentAreaService.getAccessStatus().then((r) => setAccess(r.data.data)).catch(() => setAccess(null)).finally(() => setLoading(false));
  }, []);

  if (loading) return <Loading />;

  const ok = !!access?.allowed;
  const Icon = ok ? CheckCircle : access?.reason === 'Inactive' ? XCircle : AlertCircle;
  const fg = ok ? t.successText : t.dangerText;

  return (
    <Screen edges={[]}>
      <Card style={{ backgroundColor: ok ? t.successBg : t.dangerBg, alignItems: 'center', paddingVertical: 32, gap: 10 }}>
        <Icon size={48} color={fg} />
        <Txt style={{ fontSize: 18, fontWeight: '700' }} color={fg}>{ok ? 'Acesso ativo' : 'Acesso bloqueado'}</Txt>
        {access?.message ? <View style={{ maxWidth: 300 }}><Txt variant="muted" style={{ textAlign: 'center' }}>{access.message}</Txt></View> : null}
      </Card>
    </Screen>
  );
}
