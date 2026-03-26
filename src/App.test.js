import { render, screen } from '@testing-library/react';
import App from './App';

test('renders raw score heading', () => {
  render(<App />);
  const headingElement = screen.getByText(/raw scores details/i);
  expect(headingElement).toBeInTheDocument();
});
