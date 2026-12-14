import { useState } from 'react';

import { router } from 'expo-router';
import { Badge, Button, Card, Row, Txt } from './ui';
import { exploreService } from '../services/exploreService';
import { apiErrorMessage } from '../services/api';
import { showAlert } from '../utils/alert';

/** Card de personal no Explorar, com seguir/salvar. */
export function TrainerCard({ trainer, onChange }) {
  const [busy, setBusy] = useState(false);

  const toggle = async (kind) => {
    setBusy(true);
    try {
      if (kind === 'follow') {
        if (trainer.isFollowedByCurrentUser) await exploreService.unfollowTrainer(trainer.trainerId);
        else await exploreService.followTrainer(trainer.trainerId);
        onChange?.({ ...trainer, isFollowedByCurrentUser: !trainer.isFollowedByCurrentUser });
      } else {
        if (trainer.isSavedByCurrentUser) await exploreService.unsaveTrainer(trainer.trainerId);
        else await exploreService.saveTrainer(trainer.trainerId);
        onChange?.({ ...trainer, isSavedByCurrentUser: !trainer.isSavedByCurrentUser });
      }
    } catch (err) {
      showAlert('Personais', apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={{ gap: 8 }}>
      <Txt variant="strong">{trainer.brandName || trainer.fullName}</Txt>
      <Txt variant="muted">{trainer.headline || trainer.bio || 'Personal trainer'}</Txt>
      <Row>
        {trainer.serviceMode ? <Badge>{trainer.serviceMode}</Badge> : null}
        {trainer.acceptingStudents ? <Badge variant="success">Aceitando alunos</Badge> : null}
        {trainer.distanceKm != null ? <Badge variant="info">{`A ${trainer.distanceKm} km`}</Badge> : null}
      </Row>
      <Txt variant="small">{trainer.city || '-'}{trainer.state ? `, ${trainer.state}` : ''}</Txt>
      {onChange ? (
        <Row>
          <Button size="sm" variant={trainer.isFollowedByCurrentUser ? 'secondary' : 'primary'} title={trainer.isFollowedByCurrentUser ? 'Seguindo' : 'Seguir'} disabled={busy} onPress={() => toggle('follow')} />
          <Button size="sm" variant="outline" title={trainer.isSavedByCurrentUser ? 'Salvo' : 'Salvar'} disabled={busy} onPress={() => toggle('save')} />
          {trainer.slug ? (
            <Button size="sm" variant="outline" title="Ver perfil" onPress={() => router.push({ pathname: '/p/[slug]', params: { slug: trainer.slug } })} />
          ) : null}
        </Row>
      ) : null}
    </Card>
  );
}
