import { Linking, View } from 'react-native';
import { ExternalLink } from 'lucide-react-native';
import { Badge, Button, Card, Row, Txt } from './ui';
import {
  appointmentStatusLabel, appointmentStatusVariant, appointmentTypeLabel, formatDateTime,
} from '../utils/format';

export function AppointmentCard({ item, showStudent, actions }) {
  const end = item.endAt ? new Date(item.endAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : null;
  return (
    <Card style={{ gap: 8 }}>
      <Row style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Txt variant="strong">{item.title}</Txt>
          <Txt variant="small">
            {appointmentTypeLabel[item.type] || item.type} · {formatDateTime(item.startAt)}{end ? ` – ${end}` : ''}
          </Txt>
          {showStudent ? <Txt variant="small">{item.studentName || 'Sem aluno vinculado'}</Txt> : null}
          {item.location ? <Txt variant="small">Local: {item.location}</Txt> : null}
        </View>
        <Badge variant={appointmentStatusVariant[item.status]}>{appointmentStatusLabel[item.status] || item.status}</Badge>
      </Row>
      {actions || item.onlineMeetingUrl ? (
        <Row>
          {actions}
          {item.onlineMeetingUrl ? (
            <Button size="sm" variant="outline" icon={ExternalLink} title="Abrir link" onPress={() => Linking.openURL(item.onlineMeetingUrl)} />
          ) : null}
        </Row>
      ) : null}
    </Card>
  );
}
