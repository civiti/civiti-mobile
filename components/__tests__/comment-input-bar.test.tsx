import { fireEvent, render, screen } from '@testing-library/react-native';

import { CommentInputBar } from '@/components/comment-input-bar';
import { Localization } from '@/constants/localization';

jest.mock('@/hooks/use-comments', () => ({
  useCreateComment: () => ({ mutate: jest.fn(), isPending: false }),
}));
jest.mock('@/store/auth-context', () => ({ useAuth: () => ({ requireAuth: jest.fn() }) }));

const text = Localization.comments;

it('says who sees and checks a comment once somebody writes one', async () => {
  await render(<CommentInputBar issueId="1" replyingTo={null} onClearReply={jest.fn()} />);
  expect(screen.queryByText(text.publicNote)).toBeNull();

  await fireEvent.changeText(screen.getByLabelText(text.placeholder), 'Și la noi');
  expect(screen.getByText(text.publicNote)).toBeTruthy();
});
