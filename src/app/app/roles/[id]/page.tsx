import { RolePage } from '../role-page';

type Props = { params: Promise<{ id: string }> };

export default async function OneRolePage({ params }: Props) {
  return <RolePage id={(await params).id} />;
}
