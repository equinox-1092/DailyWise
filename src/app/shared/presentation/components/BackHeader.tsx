import { router } from 'expo-router';
import { AppText, IconButton, Row } from './primitives';

export const BackHeader = ({ title }: { title: string }) => (
  <Row style={{ marginLeft: -12 }}>
    <IconButton icon="arrow-left" label="Atrás" onPress={() => router.back()} />
    <AppText variant="title">{title}</AppText>
  </Row>
);
