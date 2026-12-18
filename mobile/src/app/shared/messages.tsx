import React from 'react';
import { ConversationListView } from '../../components/ConversationList';

export default function MessagesScreen() {
  return (
    <ConversationListView
      subtitle="Your conversations"
      emptySubtitle="Message a farmer from any product or farmer page."
      fallbackName="User"
    />
  );
}
