import { Home } from "./pages/Home";
import { Wall } from "./Wall";

export function App() {
  return (
    <>
      <Wall />
      <Home onStart={() => {}} starting={false} error={null} />
    </>
  );
}
