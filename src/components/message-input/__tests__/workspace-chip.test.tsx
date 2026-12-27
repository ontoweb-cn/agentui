import { WorkspaceChip } from '@/components/message-input/workspace-chip';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

describe('WorkspaceChip', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('展示当前工作区路径末段', () => {
    render(
      <WorkspaceChip
        workspaceValue="/tmp/e2e-ws-demo"
        onWorkspaceSave={jest.fn().mockResolvedValue(true)}
      />,
    );
    expect(screen.getByTestId('chat-workspace-chip')).toHaveTextContent(
      'e2e-ws-demo',
    );
  });

  it('未设置时展示占位文案', () => {
    render(<WorkspaceChip workspaceValue="" onWorkspaceSave={jest.fn()} />);
    expect(screen.getByTestId('chat-workspace-chip')).toHaveTextContent(
      'Set workspace',
    );
  });

  it('保存工作区并勾选默认(回调收到 setAsDefault=true)', async () => {
    const onSave = jest.fn().mockResolvedValue(true);
    render(<WorkspaceChip workspaceValue="" onWorkspaceSave={onSave} />);
    fireEvent.click(screen.getByTestId('chat-workspace-chip'));
    const input = await screen.findByTestId('chat-workspace-input');
    fireEvent.change(input, { target: { value: '/tmp/e2e-ws-demo' } });
    fireEvent.click(screen.getByTestId('chat-workspace-default-checkbox'));
    fireEvent.click(screen.getByTestId('chat-workspace-save'));
    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith('/tmp/e2e-ws-demo', true);
    });
  });

  it('相对路径本地拒绝,不调用保存回调', async () => {
    const onSave = jest.fn();
    render(<WorkspaceChip workspaceValue="" onWorkspaceSave={onSave} />);
    fireEvent.click(screen.getByTestId('chat-workspace-chip'));
    const input = await screen.findByTestId('chat-workspace-input');
    fireEvent.change(input, { target: { value: 'relative/path' } });
    fireEvent.click(screen.getByTestId('chat-workspace-save'));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });
    expect(onSave).not.toHaveBeenCalled();
  });
});
